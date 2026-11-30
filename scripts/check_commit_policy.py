import re
import sys

BANNED = [
    (r'co-authored-by', 'Co-Authored-By trailer'),
    (r'\bclaude\b', 'mention of Claude'),
    (r'\banthropic\b', 'mention of Anthropic'),
    (r'\bopen\s?ai\b', 'mention of OpenAI'),
    (r'\bchat\s?gpt\b', 'mention of ChatGPT'),
    (r'\bgpt(-?\d[\w.]*)?\b', 'mention of GPT'),
    (r'\bcopilot\b', 'mention of Copilot'),
    (r'\bgemini\b', 'mention of Gemini'),
    (r'\bllms?\b', 'mention of LLMs'),
    (r'large language models?', 'mention of LLMs'),
    (r'\bcodex\b', 'mention of Codex'),
    (r'\bdeepseek\b', 'mention of DeepSeek'),
    (r'\bmistral\b', 'mention of Mistral'),
    (r'\bllama\b', 'mention of Llama'),
    (r'\b(sonnet|opus|haiku) \d', 'mention of a model name'),
    (r'\bai[- ](generated|assisted|assistant)\b', 'mention of AI generation'),
    (r'generated (with|by) ', 'tool attribution'),
    ('\U0001F916', 'robot emoji attribution'),
]


def message_text(raw):
    lines = []
    for line in raw.splitlines():
        if line.startswith('# ') and '>8' in line:
            break
        if line.startswith('#'):
            continue
        lines.append(line)
    return '\n'.join(lines)


def violations(text):
    found = []
    for number, line in enumerate(text.splitlines(), start=1):
        for pattern, label in BANNED:
            if re.search(pattern, line, re.IGNORECASE):
                found.append(f'  line {number}: {label}: {line.strip()}')
    return found


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else '-'
    label = sys.argv[2] if len(sys.argv) > 2 else 'commit message'
    raw = sys.stdin.read() if source == '-' else open(source, encoding='utf-8').read()
    text = message_text(raw) if source != '-' else raw
    found = violations(text)
    if found:
        print(f'Blocked: {label} breaks the attribution policy (no Co-Authored-By trailers, no mention of AI tools or models):', file=sys.stderr)
        print('\n'.join(found), file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
