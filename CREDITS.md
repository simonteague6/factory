# Credits

Factory downloads these five sources at runtime. Each snapshot retains the upstream license. The paths below are relative to the upstream repository root.

| Source | Author or copyright holder | License | Synced skills and paths |
| --- | --- | --- | --- |
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | DietrichGebert | [MIT](https://github.com/DietrichGebert/ponytail/blob/main/LICENSE) | `skills/ponytail/`, `skills/ponytail-review/` |
| [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) | Cloudflare, Inc. | [MIT](https://github.com/cloudflare/security-audit-skill/blob/main/LICENSE) | `skills/security-audit/`, including reference docs, scripts, schemas, tests and examples |
| [coldteadotai/pr-lens](https://github.com/coldteadotai/pr-lens) | Coldtea AI | [MIT](https://github.com/coldteadotai/pr-lens/blob/main/skills/pr-lens/LICENSE) | `skills/pr-lens/`, including its own license |
| [blader/humanizer](https://github.com/blader/humanizer) | Siqi Chen | [MIT](https://github.com/blader/humanizer/blob/main/LICENSE) | `humanizer` from the root `SKILL.md` and supporting archive files. [`.gitattributes`](https://github.com/blader/humanizer/blob/main/.gitattributes) excludes the duplicate `skills/` tree from ZIPs. |
| [cursor/plugins: PStack](https://github.com/cursor/plugins/tree/main/pstack) | Lauren Tan | [MIT](https://github.com/cursor/plugins/blob/main/pstack/LICENSE) | Under `pstack/skills/`: `reframe`, `sharpen`, `in-your-own-words`, `create-verification-skill`, `maintain-verification-skill`, `no-comments`, `technical-writing`, `unslop`, `no-prose`, `correct` |

PStack’s `no-comments` uses [`pstack/agents/comment-sicko.md`](https://github.com/cursor/plugins/blob/main/pstack/agents/comment-sicko.md). `create-verification-skill` includes `references/feature-map-example/{README,create-note,search}.md`.

## Companion plugin

[Simon Teague’s mp-skills](https://github.com/simonteague6/mp-skills) provides the OpenCode plugin pattern and independently syncs [Matt Pocock’s skills](https://github.com/mattpocock/skills) ([MIT](https://github.com/mattpocock/skills/blob/main/LICENSE)). The local `mp-skills` reference has no license file. Factory owns `build-spec` and `gate-pr` and does not sync Matt’s skills itself.
