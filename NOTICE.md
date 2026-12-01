# Third-party data

## O*NET
The role and skill suggestions (`src/CareerStudio.Modules/Profiles/BusinessObjects/Data/role-catalog.json.gz`)
include information from the [O*NET 31.0 Database](https://www.onetcenter.org/database.html) by the
U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) license. O*NET® is a trademark of USDOL/ETA.
Career Studio has modified all or some of this information. USDOL/ETA has not approved, endorsed, or
tested these modifications.

The file is produced by `tools/role-catalog/build.py`; see ADR 0009.

## Fonts embedded in PDF downloads
`src/CareerStudio.Modules/Exports/Fonts` contains, unmodified:
- **Liberation Sans** (Regular, Bold) 2.1.5, © Red Hat, Inc. and contributors, SIL Open Font License 1.1
  (`LICENSE-Liberation.txt`). Used in place of Arial.
- **Carlito** (Regular, Bold), © The Carlito Project Authors, SIL Open Font License 1.1
  (`LICENSE-Carlito.txt`). Used in place of Calibri.

See ADR 0015.
