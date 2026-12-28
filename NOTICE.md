# Third-party data

## O*NET
The role and skill suggestions (`src/CareerStudio.Modules/Profiles/BusinessObjects/Data/role-catalog.json.gz`)
include information from the [O*NET 31.0 Database](https://www.onetcenter.org/database.html) by the
U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) license. O*NET® is a trademark of USDOL/ETA.
Career Studio has modified all or some of this information. USDOL/ETA has not approved, endorsed, or
tested these modifications.

The file is produced by `tools/role-catalog/build.py`; see ADR 0009.

## ROR and GeoNames
The university suggestions (`src/CareerStudio.Modules/Profiles/BusinessObjects/Data/education-catalog.json.gz`)
use names from the [Research Organization Registry (ROR)](https://ror.org) data dump v2.17 (2026-12-14), released
under CC0, and country names from [GeoNames](https://www.geonames.org), used under the
[Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/) license. Career Studio has filtered and reshaped the data. The file is produced by
`tools/education-catalog/build.py`; see ADR 0057. The degree and field of study lists are written by Career Studio.

## Fonts embedded in PDF downloads
`src/CareerStudio.Modules/Exports/Fonts` contains, unmodified:
- **Liberation Sans** (Regular, Bold) 2.1.5, © Red Hat, Inc. and contributors, SIL Open Font License 1.1
  (`LICENSE-Liberation.txt`). Used in place of Arial.
- **Carlito** (Regular, Bold), © The Carlito Project Authors, SIL Open Font License 1.1
  (`LICENSE-Carlito.txt`). Used in place of Calibri.

See ADR 0015.

## TypeScript compiler served to browsers
The TypeScript course's exercises are type-checked in the learner's browser by **TypeScript 6.0.3**,
© Microsoft Corporation, Apache License 2.0, unmodified. It is copied from the `typescript-6` package into
`apps/web/public/ts` when the site is built, together with its `LICENSE.txt` and `ThirdPartyNoticeText.txt`.

See ADR 0030.
