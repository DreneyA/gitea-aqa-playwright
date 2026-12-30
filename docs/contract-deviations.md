# Contract deviations

`tests/api/contract` compares real responses with `/openapi3.v1.json` of the running Gitea 29.0.0. This page
explains every difference that the tests accept.

## How the comparison works

- ajv validates the body against the schema of the documented status, with formats.
- The published schemas allow any additional field, so an undocumented one would pass. The tests validate a
  copy that forbids additional fields. Nothing else is changed.
- An undocumented success status is a difference. An error status is compared with `default`, the only
  description of errors in the document. It cannot tell whether `403` is correct: that is the job of the
  [access matrix](../README.md#access-matrix).
- Each test lists the exact differences of its endpoint. A new one fails the test, and so does one that Gitea
  has fixed, which keeps this list honest.

**Limits**

- Only 49 of 270 schemas declare `required`. A field that disappears from a response is not detected for the
  other 221.
- A difference is named by its field, not by the full path, to keep the lists readable. If an endpoint already
  has `null: milestone`, the same difference in another object of that response is not reported separately.

## Accepted differences

### `null: <field>`

Fields: `added`, `assignee`, `assignees`, `auto_merge`, `closed_at`, `due_date`, `due_on`,
`merge_commit_sha`, `merged_at`, `merged_by`, `milestone`, `modified`, `projects`, `pull_request`, `removed`,
`requested_reviewers`, `requested_reviewers_teams`, `signer`, `status_check_contexts`, `submodule_git_url`,
`target`.

The document never declares a field as nullable, but Go writes an empty pointer or slice as `null`. A client
generated from the document has a wrong type: `issue.milestone.title` compiles and fails at run time.

### `undocumented: username`

Every user object contains `username` with the same value as `login`. `User.MarshalJSON` in
`modules/structs/user.go` adds it for backward compatibility, and the generator of the document does not see it.

### `empty: <field>`

Fields: `avatar_url`, `original_url`, `pull_request_url`.

The document says `format: uri`. Gitea returns an empty string when there is no value.

### `format: ssh_url`

The document says `format: uri`. The value has the scp-like form `git@host:owner/repo.git`, which Git accepts
and which is not a URI.

### `undocumented status: 201`

`POST /repos/{owner}/{repo}/transfer` documents only `202`. When the new owner first has to accept the
transfer, Gitea returns `201` (`routers/api/v1/repo/transfer.go`).

### `missing body`

`PATCH /repos/{owner}/{repo}/issues/{index}` answers a user without the right to edit with `403` and an empty
body. The document promises an `APIError` with a message.
