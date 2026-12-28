These static WOFF files are for server-side resume exports. Each family is distributed under its adjacent SIL Open Font License.

Sources from the Google Fonts repository:

- [Noto Sans](https://github.com/google/fonts/tree/main/ofl/notosans)
- [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc)

To regenerate, use FontTools to instantiate the variable TTFs at width 100 (where applicable) and weights 400 and 700. For SC use only 400 to avoid a second large font. Set the style and PostScript names to match the static weight so the renderer distinguishes Regular and Bold. Set the instantiated font's flavor to `woff` and save as `<family>-<weight>.woff`. Keep all glyphs and shaping tables, including Devanagari in Noto Sans. React PDF subsets the fonts used by each document.
