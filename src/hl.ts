// Syntax colouring for code blocks (loaded only when a code block is shown).
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import matlab from 'highlight.js/lib/languages/matlab';
import rlang from 'highlight.js/lib/languages/r';
import markdown from 'highlight.js/lib/languages/markdown';
import yaml from 'highlight.js/lib/languages/yaml';
import latex from 'highlight.js/lib/languages/latex';
import plaintext from 'highlight.js/lib/languages/plaintext';
import ruby from 'highlight.js/lib/languages/ruby';
import dart from 'highlight.js/lib/languages/dart';
import lua from 'highlight.js/lib/languages/lua';
import arduino from 'highlight.js/lib/languages/arduino';
import vbnet from 'highlight.js/lib/languages/vbnet';

const GRAMMARS = { bash, c, cpp, csharp, css, go, java, javascript, json, kotlin, php, python, rust, sql, swift, typescript, xml, matlab, r: rlang, markdown, yaml, latex, plaintext, ruby, dart, lua, arduino, vbnet };
for (const [id, def] of Object.entries(GRAMMARS)) hljs.registerLanguage(id, def);

export const highlight = (code: string, lang: string) => hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
