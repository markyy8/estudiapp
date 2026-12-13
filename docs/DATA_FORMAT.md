# Data formats

## Subject banks: `app/data/<sid>.json`

One file per subject. Subject ids and files are registered in `app/data/workspace.json` (loaded into
`SUBJ_META` at boot), which also holds colour, mock-exam weights (`w: {t, w, e}` = test / written / exercises), per-part
minimum marks (`min`), number of exercises in a mock (`nEx`) and preferred exercise type.

The full authoring spec, including target quantities and rules, is
[`content/SPEC.md`](../content/SPEC.md) (in Spanish). Shape:

```jsonc
{
  "id": "alg", "nombre": "Álgebra Lineal", "corto": "ALG",
  "examen": "2027-01-20",                 // default exam date, user can override in Ajustes
  "evaluacion": "exam format, weights, minimums…",
  "temas": [{ "id": "t3", "n": 3, "titulo": "…", "bloque": "teoria|practica", "peso": 1-3,
              "resumen": "…", "ideas": ["…"], "trampas": ["…"], "fuentes": ["file names"] }],
  "test": [{ "tema": "t3", "q": "HTML allowed", "code": "optional", "opts": ["A","B","C","D"],
             "ok": 0-3, "exp": "explanation", "src": "source", "dif": 1-3 }],
  "flash": [{ "tema": "t3", "f": "front", "b": "back" }],
  "escritas": [{ "tema": "t3", "q": "…", "modelo": "model answer", "criterios": ["…"], "src": "…" }],
  "ejercicios": [{ "id": "bd-norm-1", "tema": "t3", "tipo": "codigo|sql|diseno|problema",
                   "lenguaje": "java|c|bash|sql|texto|mates", "titulo": "…", "lvl": 1-4,
                   "enunciado": "HTML", "starter": "…", "pistas": ["…"], "solucion": "…",
                   "criterios": ["…"], "src": "…" }]
}
```

**Keys.** Test and flashcard progress is keyed by `"<sid>:<index>"` (position in the array), so
**append new items at the end** and don't reorder or delete existing ones, or saved progress
will point at the wrong question. Exercises are keyed by their `id`. Generated questions live in
`S.gen` and are keyed `"<sid>:g<tema>"`.

HTML in `q`, `opts`, `exp`, `enunciado`, `modelo` is rendered as HTML (trusted content). Keep it
to simple tags: `<code> <b> <i> <p> <ul> <li> <pre> <table>`.

## Library: `app/data/library.json`
Array of source documents shown in Biblioteca and linked from topics:
`{ "sid", "sec" (course section), "name", "fn" (file name), "u" (link to the original file) }`.

## Course material: `content/` (course packs only)
Optional and private. The source text a bundled course pack was generated from, its file index, and
`content/SPEC.md`, the generation spec. Users' own subjects are made in the app instead
(`app/create.js`).

## Workspace: `app/data/workspace.json`

The course pack: who the app is for and which subjects ship with it. Missing file = empty app.

```jsonc
{
  "profile": { "label": "sidebar subtitle", "course": "course context for AI prompts",
               "name": "greeting name (league nick wins)", "footer": "sidebar footnote",
               "libraryNote": "Biblioteca intro, {n} = number of files" },   // every field optional
  "subjects": [ { "id": "bd", "file": "data/bd.json", "color": "#14b8a6",
                  "w": { "t": .4, "w": .2, "e": .4 }, "min": { "t": 4 }, "nEx": 1,
                  "exTipo": "problema", "minNote": "…" } ],
  "deadlines": [ { "id": "tad", "sid": "edya", "date": "2026-12-21", "hora": "14:00", "t": "title", "d": "detail" } ]
}
```

## Imported subjects

Ajustes, Inicio (when empty) and Asignaturas accept a bank `.json` in the format above, plus an optional
`"meta"` object with the same fields as a workspace subject (`color`, `w`, `min`, `nEx`, `exTipo`, `minNote`).
`normBank()` (`core.js`) validates it: drops items with a missing or unknown `tema`, out-of-range `ok`, or
duplicate exercise ids; builds an id of `[a-z0-9]` from `id`/`corto`; and sanitises every HTML field to a
small allow-list of tags with no attributes. Banks are stored whole in IndexedDB (`estudiapp-banks`).
