# Define cross-language APIs with Protobuf and Connect

API contracts will be authored as versioned Protobuf files and processed with Buf to generate Go server code and TypeScript clients. Connect will serve these contracts over HTTP without requiring a gRPC-Web proxy. `Base` owns common contracts such as authentication, while each business app owns its domain contracts.

We considered maintaining handwritten TypeScript types or using OpenAPI. Protobuf with Connect was selected because the same source defines both sides of the Go/TypeScript boundary, including validation and RPC semantics. Generated code is never edited manually, and streaming is added only for use cases that need it.
