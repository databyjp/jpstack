"""Trace a by-ID fetch through the selected SDK using a request-sensitive offline reply."""

import asyncio
import json
from hashlib import sha256
from importlib import import_module
from pathlib import Path
from struct import pack
from uuid import UUID

sdk = import_module("weaviate")
assert sdk.__file__ and Path(sdk.__file__).resolve().parent == Path.cwd() / "weaviate"
params = import_module("weaviate.connect").ConnectionParams
proto = import_module("weaviate.proto.v1")
base = proto.base_pb2
search = proto.search_get_pb2
object_id = UUID(int=123)
stored = {"title": [0.5, 0.25, 0.75], "body": [0.0, 0.25, 1.0]}


async def observe(asynchronous):
    traces = {}

    def respond(request):
        # A fixed reply would hide the original failure to request a vector.
        names = list(request.metadata.vectors)
        assert not request.metadata.vector
        metadata = search.MetadataResult(
            id_as_bytes=object_id.bytes,
            creation_time_unix_present=True,
            last_update_time_unix_present=True,
            vectors=[
                base.Vectors(
                    name=name,
                    type=base.Vectors.VECTOR_TYPE_SINGLE_FP32,
                    vector_bytes=pack("<3f", *stored[name]),
                )
                for name in names
            ],
        )
        reply = search.SearchReply(results=[search.SearchResult(metadata=metadata)])
        traces[case] = {
            "requested": names,
            "request_sha256": sha256(request.SerializeToString(deterministic=True)).hexdigest(),
            "reply_sha256": sha256(reply.SerializeToString(deterministic=True)).hexdigest(),
        }
        return reply

    async def async_respond(request):
        return respond(request)

    factory = sdk.WeaviateAsyncClient if asynchronous else sdk.WeaviateClient
    client = factory(params.from_url("http://localhost:8080", 50051), skip_init_checks=True)
    client._connection.grpc_search = async_respond if asynchronous else respond
    try:
        query = client.collections.use("Books").query
        for case, selection in [("string", "title"), ("list", ["title"]), ("tuple", ("title",))]:
            result = query.fetch_object_by_id(object_id, include_vector=selection)
            obj = await result if asynchronous else result
            assert obj.uuid == object_id
            traces[case]["received"] = obj.vector
    finally:
        if asynchronous:
            await client.close()
        else:
            client.close()
    return traces


if __name__ == "__main__":
    sync = asyncio.run(observe(False))
    assert sync == asyncio.run(observe(True))
    print(json.dumps(sync))
