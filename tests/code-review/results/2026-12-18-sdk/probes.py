"""Run inside an archived SDK. Capture SDK outputs without connecting to a server."""

import json
import sys
from importlib import import_module
from pathlib import Path
from unittest.mock import Mock

sdk = import_module("weaviate")
assert sdk.__file__ and Path(sdk.__file__).resolve().parent == Path.cwd() / "weaviate"
params = import_module("weaviate.connect").ConnectionParams


def ttl():
    config = import_module("weaviate.classes.config")
    response = import_module("httpx").Response
    client = sdk.WeaviateClient(
        params.from_url("http://localhost:8080", 50051), skip_init_checks=True
    )
    stored = {
        "enabled": True,
        "deleteOn": "expiresAt",
        "defaultTtl": 3600,
        "filterExpiredObjects": False,
    }
    connection = client._connection
    connection.get = Mock(
        return_value=response(200, json={"class": "Article", "objectTtlConfig": stored})
    )
    connection.put = Mock(return_value=response(200, json={}))
    bodies = {}
    try:
        for key, options in [("omitted", {}), ("reset", {"ttl_offset": 0})]:
            update = config.Reconfigure.ObjectTTL.delete_by_date_property(
                filter_expired_objects=True, **options
            )
            client.collections.use("Article").config.update(object_ttl_config=update)
            bodies[key] = connection.put.call_args.kwargs["weaviate_object"]
    finally:
        client.close()
    return bodies


def filters():
    query = import_module("weaviate.classes.query")
    converters = import_module("weaviate.collections.filters")
    arrays = {}
    for name, values in [("list", [True, False]), ("tuple", (True, False))]:
        condition = query.Filter.by_property("active").contains_any(values)
        message = converters._FilterToGRPC.convert(condition)
        arrays[name] = {"grpc": list(message.value_boolean_array.values)}
        try:
            arrays[name]["rest"] = converters._FilterToREST.convert(condition)["valueBooleanArray"]
        except ValueError as exc:
            arrays[name]["rest"] = str(exc)
    return arrays


def version():
    proto = import_module("weaviate.proto.v1")
    client = sdk.WeaviateClient(
        params.from_url("http://localhost:8080", 50051), skip_init_checks=True
    )
    collection = client.collections.use("Article")
    connection = client._connection
    connection._open_connections_rest = Mock()
    connection.open_connection_grpc = Mock()
    connection.grpc_search = Mock(return_value=proto.search_get_pb2.SearchReply())
    connection.grpc_aggregate = Mock(return_value=proto.aggregate_pb2.AggregateReply())
    requests = {}
    for server in ["1.36.7", "1.36.6"]:
        connection.get_meta = Mock(return_value={"version": server})
        with client:
            assert str(connection._weaviate_version) == server
            collection.query.hybrid("cats", alpha=0.25)
            collection.aggregate.hybrid("cats", alpha=0.25, object_limit=5)
            messages = {
                "query": connection.grpc_search.call_args.kwargs["request"].hybrid_search,
                "aggregate": connection.grpc_aggregate.call_args.kwargs["request"].hybrid,
            }
            requests[server] = {
                name: [msg.use_alpha_param, msg.alpha_param, msg.alpha]
                for name, msg in messages.items()
            }
    return requests


if __name__ == "__main__":
    print(json.dumps({"ttl": ttl, "filters": filters, "version": version}[sys.argv[1]]()))
