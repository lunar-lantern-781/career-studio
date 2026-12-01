# ADR 0011 — Reading an uploaded resume into the profile

Status: accepted · 2026-11-30 · this is slice 1c of ADR 0008, brought forward at the product owner's request

## Decision
`POST /profile/import/resume` takes a .docx or PDF and returns a **proposal**: name, current position,
current client and skills. The person reviews it in the browser and chooses what goes into the profile
form; only saving the profile stores anything.

- **The file is untrusted.** Its type is decided from its first bytes, not its name. Limits are applied
  before parsing: 5 MB upload, 20 MB per zip entry uncompressed (zip bombs), 15 PDF pages, 60,000
  characters. Parser errors are replaced by a plain message. The file is processed in memory and never
  written to disk. No new dependency: DocumentFormat.OpenXml and PdfPig were already referenced.
- **Two readers behind one flow.**
  - *Basic* (`RuleBasedResumeExtractor`, always available, nothing leaves the machine): recognises skills
    from vocabulary the app already has (the related-skills map and the role catalogue), a name near the
    top, the first job title the catalogue knows, and the first `Client:` line. It prefers returning
    nothing over guessing.
  - *AI* (`OpenAiResumeExtractor` behind `IResumeAiExtractor`): used when `OpenAI:ApiKey` is set. Sends
    the resume **text** to OpenAI's chat completions API with a strict JSON schema. If the call fails,
    the basic reader is used and the result says so.
- **AI output is untrusted too.** Both readers' results go through `ResumeExtractionRules.Clean`
  (lengths, single-line text, de-duplication under aliases, valid kinds, at most 60 skills). The prompt
  tells the model to treat the resume as data; and because the output is only a proposal shown to the
  person, an instruction hidden in a resume cannot change stored data by itself.
- **Disclosure.** `GET /profile/import` reports whether AI is enabled, and the upload card states
  whether the text will be sent to OpenAI before anything is uploaded.
- **Secrets and logs.** The key comes from user secrets or the `OpenAI__ApiKey` environment variable,
  never a committed file. Resume text, the key and the provider's error bodies are not logged.
- **Cost and abuse.** Uploads have their own rate limit (10 per minute per user by default).
- The route disables ASP.NET antiforgery tokens, which this API does not use anywhere: unsafe requests
  must carry the `X-CareerStudio-Client` header, which a cross-site form post cannot add.

## Verified
Besides the fake-handler tests, the OpenAI adapter was run against the live service on 2026-11-30 with a
fictional resume (model `gpt-6.2-astra`); see ADR 0012.

## Not included yet
Work history, education and the base resume itself (ADR 0008) are not read from the upload.
