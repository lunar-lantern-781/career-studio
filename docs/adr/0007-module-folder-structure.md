# ADR 0007 — Backend as monolith modules with BO / DO / Managers / ExternalServices folders

Status: accepted · 2026-11-30 · supersedes the backend layout in ADR 0001

## Context
ADR 0001 split the backend into layer projects (`Domain`, `Application`, `Infrastructure`).
At the Milestone 1 review the project owner asked for a module-first layout with separate folders
for business objects, data objects, external services and managers.

## Decision
One class library, `src/CareerStudio.Modules`, organised by module. `Api` and `Worker` remain thin hosts.

```
src/CareerStudio.Modules/
  Resumes/
    BusinessObjects/    content model and rules: ResumeContent, SectionTypes, YearMonth, TextSanitizer,
                        ContentNormalizer, ContentValidator, ContentIssueAnalyzer, ContentJson, ContentFactory
    DataObjects/        Resume, ResumeRevision (+ table mapping), request/response DTOs
    Managers/           ResumeManager — use cases, ownership, concurrency
  Templates/
    BusinessObjects/    ResumeDesign, DesignRules, TemplateCatalog
    DataObjects/        Template (+ mapping), TemplateDto
    Managers/           TemplateManager
  Exports/
    DataObjects/        ExportJob, Artifact (+ mapping), status / format / error constants
    ExternalServices/   IArtifactStore, FileSystemArtifactStore
                        (Milestone 3 adds BusinessObjects/, Managers/ExportManager and the PDF converter here)
  Identity/
    DataObjects/        User (+ mapping)
    Managers/           ICurrentUser, HttpCurrentUser
  Shared/               AppException types, ETag, ValidationErrors, ModuleRegistration
    Persistence/        ICareerStudioDb, CareerStudioDbContext, DatabaseInitializer, Migrations/
```

Folder meanings
- **BusinessObjects** — business rules and the objects they act on. No database or HTTP access.
- **DataObjects** — what is stored or sent: entities with their EF table mapping, and DTOs.
- **Managers** — orchestrate a use case: load data objects, apply business objects, save. The API calls managers only.
- **ExternalServices** — anything outside the process: file storage, document renderers, later the AI client. Always behind an interface.

Rules
- A module may use another module's `BusinessObjects`, `DataObjects` and `Managers`; it does not reach into another module's `ExternalServices`.
- `Shared` depends on nothing but data objects (for the DbContext); modules depend on `Shared`.
- New features (profile, job analysis, AI) arrive as new module folders with the same four sub-folders.

## Consequences
- Easier to find everything about one feature in one place.
- Boundaries are now by convention: the compiler no longer stops business objects from referencing
  EF Core or a manager, as the separate `Domain` project did. Reviews must enforce it; if that
  proves insufficient, each module can be promoted to its own project without renaming namespaces.
- No behaviour change: the database model is identical (verified with `ef migrations has-pending-model-changes`)
  and all existing tests pass unchanged apart from namespaces.
