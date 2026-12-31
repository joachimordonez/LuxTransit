# LuxTransit — development instructions

## English-first development and localization

English (`en`) is the canonical development language of LuxTransit.

- Implement and test each new feature in English first.
- Use centralized translation keys from the beginning; do not hardcode user-facing interface text.
- Validate functionality, behavior, security and regression tests before localizing the feature.
- Once the English implementation is stable, adapt it to French (`fr`), German (`de`) and Luxembourgish (`lb`).
- Missing translations must gracefully fall back to English during development.
- Validate translations with appropriate spellchecking dictionaries and review grammar, natural phrasing, terminology, accessibility labels and layout overflow. For Luxembourgish, consult Spellchecker.lu/Hunspell and LOD.lu where available, including the n-Reegel; disclose any validation that could not be performed.
- Preserve official stop names, destination names and line identifiers.
- Keep feature implementation and localization updates in separate Git commits whenever practical.
- Incomplete translations must not block feature development, but all four supported languages must be complete and tested before a stable public release.
