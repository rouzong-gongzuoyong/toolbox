# Linear GraphQL Bridge

A small, owner-private ChatGPT Sites MCP bridge for precise Linear GraphQL reads and writes. It was developed for shared work memory and engineering handoffs, where returning entire records unnecessarily can exhaust chat capacity.

## Tested environment / 實際使用環境

The original Bridge was used with the **ChatGPT desktop app on Windows**, both in ordinary Chat conversations and in Codex engineering tasks. Its six tools were exposed through a custom, private ChatGPT Plugin/App backed by a **ChatGPT Sites MCP server** (Cloudflare Worker). The optional notebook Skill was attached to that plugin. Dot also used the same connected App for verification and engineering handoffs.

這是實際使用過的 ChatGPT 桌面版／一般聊天／Codex／私人 Plugin 環境，而不只是一組抽象的 MCP API。新部署須使用自己的 Sites App、Linear 工作區及金鑰。

The exported source and offline tests do not require the original account. Compatibility with other MCP clients, direct standalone Codex CLI connections, other hosting providers, operating systems, or browser/mobile clients is not claimed. In particular, a private Sites URL alone was not sufficient to connect the standalone Codex CLI in the original test; the working integration was the generated App/Plugin.

## Contents

- `src/`: GraphQL operation validation, upstream request handling, patch engine, search, and response budget.
- `worker/`: Cloudflare Worker ES module for the **ChatGPT Sites** MCP integration.
- `test/`: offline synthetic and mocked-upstream tests (no Linear account or secret needed).
- `plugin-template/`: optional notebook skill and illustrative app-backed plugin manifest templates, not an install-ready plugin.
- [Research notes](research/2026-12-17-d-class-ai-death-log.en.md) ([繁體中文](research/2026-12-17-d-class-ai-death-log.md)): informal capacity experiments and motivation.

## Tools

| Tool | Purpose |
| --- | --- |
| `bridge_status` | Report synthetic/read-only/read-write configuration without calling Linear. |
| `graphql_query` | Run a single GraphQL query; select only necessary fields. |
| `graphql_mutation` | Run one explicitly authorized mutation with the server-side write gate enabled. |
| `graphql_schema` | Explore Query, Mutation, or type definitions. |
| `patch_text` | Patch issue descriptions, project/document content, or comment bodies; verify the write without returning the whole text. |
| `search` | Search metadata for issues, projects, documents, and initiatives. |

## Test locally

Requires Node.js 22+ and npm (the tests use the built-in Node test runner and Fetch APIs).

```sh
npm ci
npm test
```

No live account is needed for the tests. The synthetic fixture includes `DEMO-1` and `DEMO-LIMIT`.

## Deploy your own private Site

1. Create a new **owner-private** ChatGPT Site with a Worker ES module and MCP capability. Follow the current Sites deployment workflow.
2. Copy `.openai/hosting.example.json` to `.openai/hosting.json`; use the **new Site's own** project ID. Keep the generated file local.
3. Run `npm run build`. The bundled Worker and manifest are generated in `dist/`. Use your Site's normal packaging and publication workflow.
4. Install/connect the app generated for **your** Site in ChatGPT or Codex. The provided plugin templates illustrate how to associate the optional notebook skill with that generated app; they contain placeholders and do not authenticate or install an app independently.
5. Verify the synthetic mode with `bridge_status` and a small `DEMO-1` query. Then configure `LINEAR_API_KEY` as a **server-side runtime secret**, with the minimum required Linear permissions. Do not paste it into a tool argument, a plugin manifest, a chat, or Git.
6. Verify a small read against your own test record. Writes remain disabled unless the runtime variable `LINEAR_ENABLE_WRITES` is exactly `true` **and** the API key permits writes. Enable only if needed, on the private Site.

### Security boundary

This Worker assumes the **trusted Sites authentication edge** is enforcing the Site's owner-only access and supplying a verified `oai-authenticated-user-id` header. The Worker only checks that the header is present. It does **not** independently validate tokens, enforce a user allowlist, or provide multi-tenant credentials. Do not expose the Worker directly to an untrusted public endpoint or deploy it outside Sites without adding your own real authentication and authorization boundary. Do not publish an existing private Site containing a usable key. A single configured key can access whatever its Linear scope permits.

Requests are sent to the fixed Linear GraphQL endpoint. Redirects are refused. The server-side write flag is not an API key; it is a separate guard. Generic mutations can perform any operation allowed to the configured key. Patches have pre-write checks and post-write verification, but not atomic compare-and-swap against external editors. After timeouts or verification mismatches, inspect the target before retrying.

The serialized MCP result is capped at 1,000,000 UTF-16 code units. This is a conservative engineering budget, **not** a guarantee of ChatGPT's context or conversation capacity.

## Example tool arguments

Read an issue by identifier (substitute an issue in your own workspace):

```json
{"query":"query Q($id:String!){issue(id:$id){id identifier title state{id name}}}","variables":{"id":"DEMO-42"}}
```

List comment metadata (use the returned cursor for the next page):

```json
{"query":"query Q($id:String!,$after:String){issue(id:$id){comments(first:10,after:$after){nodes{id createdAt url} pageInfo{hasNextPage endCursor}}}}","variables":{"id":"DEMO-42","after":null}}
```

Read a single comment, using its UUID:

```json
{"query":"query Q($id:String!){comment(id:$id){id body updatedAt url}}","variables":{"id":"<comment UUID>"}}
```

Inspect a mutation's schema without executing it:

```json
{"mode":"detail","kind":"mutation","name":"commentCreate"}
```

Create a comment using an authorized mutation:

```json
{"query":"mutation M($input:CommentCreateInput!){commentCreate(input:$input){success comment{id url}}}","variables":{"input":{"issueId":"<issue UUID>","body":"Handoff note"}}}
```

Patch an exact sentence in a comment:

```json
{"kind":"comment","id":"<comment UUID>","patch":[{"op":"replace","old_string":"Status: pending","new_string":"Status: accepted"}]}
```

Supported patch operations: `replace`, `replace_range`, `insert_before`, `insert_after`, `prepend`, `append`. Use unique anchors. A verification mismatch is not proof that the write did not happen; Linear may normalize Markdown links.

## Evidence and limits

This is a sanitized export of the tested Sites implementation, not a new deployment. The original was verified against Linear, but the generic connection templates require setup and independent verification in each new environment. Attachment and image operations are not implemented. The included tests are offline tests; they do not prove authentication or availability of another person's hosted app.

## License

The original Bridge software and accompanying technical documentation are licensed under [MIT](LICENSE). The research records under `research/` use [CC BY 4.0](research/LICENSE.md). Third-party materials and dependencies retain their own applicable licenses.
