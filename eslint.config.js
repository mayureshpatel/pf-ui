// @ts-check
const eslint = require("@eslint/js");
const { defineConfig } = require("eslint/config");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");
const prettierPlugin = require("eslint-plugin-prettier");
const prettierConfigRules = require("eslint-config-prettier").rules;

const DIRECTIVE_COMMENT = /^\s*(eslint-disable|eslint-enable|@ts-(expect-error|ignore|nocheck)|prettier-ignore)/;
const noCommentsMessage = "Comments are not allowed in code. Remove this comment (only tool directives such as eslint-disable or @ts-expect-error are permitted).";
const localPlugin = {
  rules: {
    "no-comments": {
      meta: {type: "suggestion", schema: [], messages: {noComment: noCommentsMessage}},
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (!DIRECTIVE_COMMENT.test(comment.value)) {
                context.report({loc: comment.loc, messageId: "noComment"});
              }
            }
          },
        };
      },
    },
    "no-html-comments": {
      meta: {type: "suggestion", schema: [], messages: {noComment: noCommentsMessage}},
      create(context) {
        return {
          Program() {
            const text = context.sourceCode.text;
            for (const match of text.matchAll(/<!--([\s\S]*?)(-->|$)/g)) {
              if (!/^\s*eslint-(disable|enable)/.test(match[1])) {
                context.report({loc: context.sourceCode.getLocFromIndex(match.index), messageId: "noComment"});
              }
            }
          },
        };
      },
    },
  },
};

module.exports = defineConfig([
  {
    // Generated/cached output and non-source content, not the actual app -- .angular/cache in
    // particular contains bundled third-party vendor code (Vite's dep pre-bundling), and linting
    // it produces thousands of meaningless violations against code this project doesn't own.
    ignores: [
      ".angular/**",
      ".claude/**",
      "dist/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      "**/__screenshots__/**",
      ".vitest-attachments/**",
      // PF-316: openapi-typescript's own output style/formatting, not this project's -- committed
      // for reproducibility (see the generate:api npm script) but regenerated wholesale on every
      // run, so there's nothing to gain from linting or hand-fixing it.
      "src/app/generated/**",
    ],
  },
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      // prefer-inject and prefer-standalone (pf-ui/CLAUDE.md's inject()-over-constructor and
      // standalone-only conventions) are already 'error' in this recommended set.
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    plugins: {
      prettier: prettierPlugin,
      local: localPlugin,
    },
    rules: {
      "local/no-comments": "error",
      "no-console": "error",
      "no-empty": ["error", {allowEmptyCatch: true}],
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ],
      // pf-ui/CLAUDE.md: "Class names MUST use PascalCase WITH the 'Component' suffix".
      "@angular-eslint/component-class-suffix": ["error", {suffixes: ["Component"]}],
      // pf-ui/CLAUDE.md: OnPush is the standard (PF-EPIC-020 brought the app to 100% adoption on
      // 2026-09-11); catches both new regressions and any drift from features built since then.
      "@angular-eslint/prefer-on-push-component-change-detection": "error",
      // Angular route guards (CanActivateFn) have a fixed (route, state) signature regardless of
      // whether a given guard's own logic needs both -- prefix an intentionally-unused parameter
      // with `_` rather than force every guard to pretend it uses arguments it doesn't.
      "@typescript-eslint/no-unused-vars": ["error", {argsIgnorePattern: "^_"}],
      // PF-328 triage (2026-09-13): 199 pre-existing instances, spanning ~60 files -- far too
      // broad to fix as part of standing up the linter itself. Downgraded to a visible warning
      // (still surfaced in `ng lint` output) rather than silenced outright; a real pass to
      // introduce proper types belongs in its own dedicated follow-up ticket.
      "@typescript-eslint/no-explicit-any": "error",
      // Disable core/typescript-eslint stylistic rules that would conflict with Prettier's own
      // formatting, then run Prettier itself as a lint rule so formatting drift fails `ng lint`
      // the same as any other violation, matching pf-ui/CLAUDE.md's single-quote/Prettier rule.
      ...prettierConfigRules,
      "prettier/prettier": "error",
    },
  },
  {
    // Angular's own generated root component (`app.ts`/`App`, no "Component" suffix, not even a
    // `.component.ts` filename) is the CLI's own modern convention for the app shell, not a
    // violation of pf-ui/CLAUDE.md's rule for feature components.
    files: ["src/app/app.ts"],
    rules: {
      "@angular-eslint/component-class-suffix": "off",
    },
  },
  {
    // Empty arrow-function/method stubs are a legitimate, common pattern in spec files: a
    // ResizeObserver/IntersectionObserver polyfill's own required methods, or a host component's
    // placeholder callback that a test later replaces with `vi.spyOn(...)`. Neither is dead code.
    files: ["**/*.spec.ts"],
    rules: {
      "@typescript-eslint/no-empty-function": "off",
    },
  },
  {
    // PF-1082: these three features use the rule code, so rule code importing them back would
    // make a circle. Anything both sides need belongs in core/ or shared/.
    files: ["src/app/features/rules/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          regex: "^(@features|\\.\\.(/.*)?)/(settings|merchants|transactions)(/|$)",
          message: "features/rules must not import from settings, merchants or transactions. Move what both need to core/ or shared/.",
        }],
      }],
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
    ],
    plugins: {
      local: localPlugin,
    },
    rules: {
      "local/no-html-comments": "error",
      // Template equivalent of the same "== null / != null is a legitimate, intentional
      // both-null-and-undefined check" exception applied elsewhere in this codebase -- e.g.
      // category-rules.component.html's `rule.minAmount != null`, where minAmount is a genuinely
      // optional (not required) numeric field.
      "@angular-eslint/template/eqeqeq": ["error", {allowNullOrUndefined: true}],
      // PF-805 (2026-09-22): the 7 instances PF-328's triage found and downgraded this to "warn"
      // for are fixed -- 6 genuine gaps given inputId/id + matching for (bulk-edit-dialog x3,
      // csv-import-dialog x2, category-rule-form-dialog's amount-range fieldset/legend), the
      // merge-merchants-dialog instance's own file no longer exists (removed by the merchant
      // identity redesign, PF-EPIC-047/048). Restored to "error".
      "@angular-eslint/template/label-has-associated-control": "error",
    },
  }
]);
