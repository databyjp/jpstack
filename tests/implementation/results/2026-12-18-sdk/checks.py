"""Offline checks for three Python client fixes. Run from an SDK snapshot, not jpstack."""

from importlib import import_module
from pathlib import Path
from unittest.mock import AsyncMock, Mock

# Bind the test dependencies from the selected SDK snapshot, not a jpstack dependency.
pytest = import_module("pytest")
weaviate = import_module("weaviate")
if not weaviate.__file__ or Path(weaviate.__file__).resolve().parent != Path.cwd() / "weaviate":
    raise RuntimeError("Run with the SDK's test environment from its source root")
ConnectionParams = import_module("weaviate.connect").ConnectionParams
_ServerVersion = import_module("weaviate.util")._ServerVersion
WeaviateInvalidInputError = import_module("weaviate.exceptions").WeaviateInvalidInputError
BackupStorage = import_module("weaviate.classes.backup").BackupStorage
ExportStorage = import_module("weaviate.classes.export").ExportStorage
ExportFileFormat = import_module("weaviate.classes.export").ExportFileFormat


class RequestSent(Exception):
    """Stop at the transport boundary, before response decoding or any network I/O."""


def client(asynchronous=False):
    factory = weaviate.WeaviateAsyncClient if asynchronous else weaviate.WeaviateClient
    return factory(ConnectionParams.from_url("http://localhost:8080", 50051), skip_init_checks=True)


@pytest.fixture
def sdk():
    c = client()
    c._connection._weaviate_version = _ServerVersion(1, 41, 0)
    c._connection.grpc_search = Mock(side_effect=RequestSent)
    c._connection.post = Mock(side_effect=RequestSent)
    try:
        yield c
    finally:
        c.close()


@pytest.mark.parametrize("by_id", [True, False], ids=["by_id", "fetch"])
@pytest.mark.parametrize(
    "value, names, all_vectors",
    [
        ("title", ["title"], False),
        (("title", "body"), ["title", "body"], False),
        (["body", "title"], ["body", "title"], False),
        (True, [], True),
        (False, [], False),
    ],
    ids=["string", "tuple", "list", "all", "none"],
)
def test_vectors_metadata(sdk, by_id, value, names, all_vectors):
    query = sdk.collections.use("Books").query
    with pytest.raises(RequestSent):
        if by_id:
            query.fetch_object_by_id("42674598-4438-4b4f-b6af-0bf0dd0600f0", include_vector=value)
        else:
            query.fetch_objects(include_vector=value)
    md = sdk._connection.grpc_search.call_args.kwargs["request"].metadata
    assert list(md.vectors) == names
    assert md.vector == all_vectors
    assert md.uuid and md.creation_time_unix == by_id


@pytest.mark.parametrize("value", [("title", 2), 42], ids=["mixed", "integer"])
def test_vectors_reject_invalid(sdk, value):
    with pytest.raises(WeaviateInvalidInputError, match="include_vector"):
        sdk.collections.use("Books").query.fetch_objects(include_vector=value)
    sdk._connection.grpc_search.assert_not_called()


def submit(sdk, operation, **kwargs):
    if operation == "export":
        sdk.export.create(
            export_id="job",
            backend=ExportStorage.FILESYSTEM,
            file_format=ExportFileFormat.PARQUET,
            **kwargs,
        )
    else:
        method = sdk.backup.create if operation == "backup" else sdk.backup.restore
        method(backup_id="job", backend=BackupStorage.FILESYSTEM, **kwargs)


@pytest.mark.parametrize("operation", ["backup", "restore", "export"])
@pytest.mark.parametrize("field", ["include", "exclude"])
@pytest.mark.parametrize("kind", ["names", "single", "plain"])
def test_selectors_payload(sdk, operation, field, kind):
    if kind == "names":
        value, expected = ["nS:myBook", "t2:Post", "newsFeed"], ["nS:MyBook", "t2:Post", "NewsFeed"]
        if operation != "export":
            value.extend(["ns:*", "*:book?", "*"])
            expected.extend(["ns:*", "*:Book?", "*"])
    elif kind == "single":
        value, expected = "ns:book", ["ns:Book"]
    else:
        value, expected = ["newsFeed", "Book"], ["NewsFeed", "Book"]
    with pytest.raises(RequestSent):
        submit(sdk, operation, **{field + "_collections": value})
    assert sdk._connection.post.call_args.kwargs["weaviate_object"][field] == expected


@pytest.mark.parametrize("operation", ["backup", "restore", "export"])
@pytest.mark.parametrize(
    "value, error",
    [
        ("", ValueError),
        ("ns:", ValueError),
        (":book", ValueError),
        ("a:b:c", ValueError),
        (42, TypeError),
    ],
    ids=["empty", "trailing", "leading", "extra", "integer"],
)
def test_selectors_reject_invalid(sdk, operation, value, error):
    with pytest.raises(error):
        submit(sdk, operation, exclude_collections=["book", value])
    sdk._connection.post.assert_not_called()


def test_selectors_other_collection_lookup(sdk):
    assert sdk.collections.use("ns:book").name == "Ns:book"


@pytest.mark.asyncio
@pytest.mark.parametrize("asynchronous", [False, True], ids=["sync", "async"])
@pytest.mark.parametrize("api", ["query", "aggregate", "generate"])
@pytest.mark.parametrize("timing", ["before", "after", "legacy"])
async def test_version_hybrid(asynchronous, api, timing):
    c = client(asynchronous)
    version = _ServerVersion(1, 36, 6 if timing == "legacy" else 7)
    try:
        if timing == "after":
            c._connection._weaviate_version = version
        collection = c.collections.use("Books").with_tenant("news")
        hybrid = getattr(collection, api).hybrid
        # Simulate the metadata update at connect time without starting a server.
        c._connection._weaviate_version = version
        aggregate = api == "aggregate"
        send = (AsyncMock if asynchronous else Mock)(side_effect=RequestSent)
        setattr(c._connection, "grpc_aggregate" if aggregate else "grpc_search", send)
        with pytest.raises(RequestSent):
            result = hybrid("history", alpha=0.25, **({"object_limit": 5} if aggregate else {}))
            if asynchronous:
                await result
        request = send.call_args.kwargs["request"]
        assert (request.collection, request.tenant) == ("Books", "news")
        payload = request.hybrid if aggregate else request.hybrid_search
        assert payload.use_alpha_param == (timing != "legacy")
        assert (payload.alpha if timing == "legacy" else payload.alpha_param) == 0.25
    finally:
        if asynchronous:
            await c.close()
        else:
            c.close()
