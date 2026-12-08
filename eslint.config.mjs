import typescriptEslint from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";

export default [{
    files: ["**/*.ts"],
}, {
    plugins: {
        "@typescript-eslint": typescriptEslint,
    },

    languageOptions: {
        parser: tsParser,
        ecmaVersion: 2022,
        sourceType: "module",
    },

    rules: {
        "@typescript-eslint/naming-convention": ["warn", {
            selector: "import",
            format: ["camelCase", "PascalCase"],
        }],

        curly: "warn",
        eqeqeq: "warn",
        "no-throw-literal": "warn",
        semi: "warn",
    },
}, {
    // The webview scripts (media/*.js): plain browser JavaScript, so no TypeScript checks run on
    // them. no-undef and no-unused-vars catch a mistyped or forgotten name before the page runs.
    files: ["media/**/*.js"],

    languageOptions: {
        ecmaVersion: 2022,
        sourceType: "script",
        globals: {
            // The browser globals the scripts use (acquireVsCodeApi and PREVIEW_BG are
            // declared in the script itself, with a /* global */ comment)
            document: "readonly",
            window: "readonly",
            getComputedStyle: "readonly",
            setInterval: "readonly",
        },
    },

    rules: {
        curly: "warn",
        eqeqeq: "warn",
        "no-throw-literal": "warn",
        semi: "warn",
        "no-undef": "warn",
        "no-unused-vars": "warn",
    },
}];