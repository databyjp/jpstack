"""Run from an archived SDK. The public clients use local replies in place of network I/O."""

import asyncio
import runpy
from datetime import UTC, datetime
from importlib import import_module
from pathlib import Path
from typing import Any
from uuid import UUID

pytest = import_module("pytest")
sdk = import_module("weaviate")
assert sdk.__file__ and Path(sdk.__file__).resolve().parent == Path.cwd() / "weaviate"
params = import_module("weaviate.connect").ConnectionParams
search = import_module("weaviate.proto.v1").search_get_pb2
storage = import_module("weaviate.classes.backup").BackupStorage.FILESYSTEM
Response = import_module("httpx").Response


def client(asynchronous):
    factory = sdk.WeaviateAsyncClient if asynchronous else sdk.WeaviateClient
    c = factory(params.from_url("http://localhost:8080", 50051), skip_init_checks=True)
    c._connection._weaviate_version = import_module("weaviate.util")._ServerVersion(1, 41, 0)
    return c


@pytest.mark.parametrize("asynchronous", [False, True])
def test_vectors_returned(asynchronous):
    observer = Path(__file__).resolve().parent.parent / "2026-12-18-vectors/observe.py"
    traces = asyncio.run(runpy.run_path(str(observer))["observe"](asynchronous))
    for form in ["list", "string", "tuple"]:
        assert traces[form]["received"] == {"title": [0.5, 0.25, 0.75]}, form
        assert traces[form]["requested"] == ["title"]


@pytest.mark.parametrize("by_id", [True, False])
@pytest.mark.parametrize(
    "selection", ["title", ("title", "body"), ["body"], True, False, ("title", 2), 3]
)
def test_vectors_selection(by_id, selection):
    c = client(False)
    requests = []

    def respond(request):
        requests.append(request.metadata)
        return search.SearchReply()

    c._connection.grpc_search = respond
    try:
        query = c.collections.use("Books").query
        fetch = query.fetch_object_by_id if by_id else query.fetch_objects
        args = (UUID(int=42),) if by_id else ()
        if selection in (("title", 2), 3):
            with pytest.raises(sdk.exceptions.WeaviateInvalidInputError, match="include_vector"):
                fetch(*args, include_vector=selection)
            assert not requests
        else:
            fetch(*args, include_vector=selection)
            (metadata,) = requests
            names = [] if isinstance(selection, bool) else list(selection)
            if isinstance(selection, str):
                names = [selection]
            assert list(metadata.vectors) == names
            assert metadata.vector == (selection is True)
    finally:
        c.close()


@pytest.mark.parametrize("asynchronous", [False, True])
@pytest.mark.parametrize("empty", [False, True])
@pytest.mark.parametrize("scenario", ["repeat", "restart", "paging"])
@pytest.mark.asyncio
async def test_iterator(asynchronous, empty, scenario):
    c = client(asynchronous)
    cursors = []
    first, second, third = (UUID(int=i) for i in (1, 2, 3))
    pages = [[]] if empty else [[second, third], []]
    pages.append([second])

    def respond(request):
        cursors.append(request.after)
        assert request.limit == 2
        return search.SearchReply(
            results=[
                search.SearchResult(metadata=search.MetadataResult(id_as_bytes=item.bytes))
                for item in pages.pop(0)
            ]
        )

    async def async_respond(request):
        return respond(request)

    c._connection.grpc_search = async_respond if asynchronous else respond
    items = c.collections.use("Books").iterator(after=first, cache_size=2)
    start = aiter if asynchronous else iter
    end = object()

    async def advance() -> Any:
        return await anext(it, end) if asynchronous else next(it, end)

    try:
        it = start(items)
        if not empty:
            assert (await advance()).uuid == second
            assert (await advance()).uuid == third
        assert await advance() is end
        expected = [str(first)] if empty else [str(first), str(third)]
        assert cursors == expected
        if scenario == "repeat":
            for _ in range(2):
                assert await advance() is end
                assert cursors == expected
        if scenario == "restart":
            it = start(items)
            assert (await advance()).uuid == second
            assert cursors == [*expected, str(first)]
    finally:
        if asynchronous:
            await c.close()
        else:
            c.close()


@pytest.mark.parametrize("asynchronous", [False, True])
@pytest.mark.parametrize("operation", ["backup", "export"])
@pytest.mark.parametrize(
    "value", ["0001-01-01T00:00:00.000Z", "0001-01-01T00:00:00Z", "real", None, "absent"]
)
@pytest.mark.asyncio
async def test_completion(asynchronous, operation, value):
    c = client(asynchronous)
    backup = operation == "backup"
    status = "SUCCESS" if value == "real" else "STARTED" if backup else "TRANSFERRING"
    entry = {
        "id": "job",
        "status": status,
        "startedAt": "2026-09-04T10:00:00Z",
        "classes": ["Book"],
    }
    if not backup:
        entry.update(backend="filesystem", path="/exports/job")
    if value != "absent":
        entry["completedAt"] = "2026-09-04T10:05:00Z" if value == "real" else value

    def respond(path, **kwargs):
        assert path == ("/backups/filesystem" if backup else "/export/filesystem/job")
        return Response(200, json=[entry] if backup else entry)

    async def async_respond(**kwargs):
        return respond(**kwargs)

    c._connection.get = async_respond if asynchronous else respond
    try:
        reply = (
            c.backup.list_backups(backend=storage)
            if backup
            else c.export.get_status(export_id="job", backend=storage)
        )
        result = await reply if asynchronous else reply
        item = result[0] if backup else result
        assert item.status.value == status
        assert item.started_at == datetime(2026, 9, 4, 10, tzinfo=UTC)
        if value == "real":
            assert item.completed_at == datetime(2026, 9, 4, 10, 5, tzinfo=UTC)
        else:
            assert item.completed_at is None
    finally:
        if asynchronous:
            await c.close()
        else:
            c.close()
