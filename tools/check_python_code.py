"""
Tools — Python site code check
What it does: Runs Python syntax, security, quality, and performance checks on project Python files.
Branch: pillar/create
Connects to: pillars/create/python-worker.js, package.json
"""
import ast
import pathlib
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
PYTHON_FOLDERS = ("community", "tools")


def loop_can_stop(body):
    pending = list(body)
    while pending:
        node = pending.pop()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            continue
        if isinstance(node, (ast.Break, ast.Return, ast.Raise)):
            return True
        pending.extend(ast.iter_child_nodes(node))
    return False


def inspect_call(node, notices):
    if isinstance(node.func, ast.Name) and node.func.id in ("eval", "exec", "__import__"):
        notices.append({"line": node.lineno, "text": "Security · Avoid running text as code."})
    elif isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name):
        if node.func.value.id == "os" and node.func.attr in ("system", "popen"):
            notices.append({"line": node.lineno, "text": "Security · Avoid running shell text directly."})
    for keyword in node.keywords:
        if keyword.arg == "shell" and isinstance(keyword.value, ast.Constant) and keyword.value.value is True:
            notices.append({"line": node.lineno, "text": "Security · Avoid shell=True when starting commands."})


def inspect_dict_keys(node, notices):
    seen = set()
    for key in node.keys:
        if not isinstance(key, ast.Constant):
            continue
        marker = (type(key.value), key.value)
        if marker in seen:
            notices.append({"line": key.lineno, "text": "Quality · Duplicate key in this dictionary."})
        seen.add(marker)


def inspect_branches(node, notices):
    for branch_name in ("body", "orelse", "finalbody"):
        statements = getattr(node, branch_name, None)
        if not isinstance(statements, list):
            continue
        for index in range(len(statements) - 1):
            if isinstance(statements[index], (ast.Return, ast.Raise, ast.Break, ast.Continue)):
                notices.append({
                    "line": statements[index + 1].lineno,
                    "text": "Quality · Code after return, raise, break, or continue never runs.",
                })
                break


def inspect_node(node, notices):
    if isinstance(node, ast.Call):
        inspect_call(node, notices)
    elif isinstance(node, ast.While) and isinstance(node.test, ast.Constant) and node.test.value:
        if not loop_can_stop(node.body):
            notices.append({"line": node.lineno, "text": "Performance · Check how this loop stops."})
    elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        defaults = list(node.args.defaults) + [item for item in node.args.kw_defaults if item is not None]
        if any(isinstance(item, (ast.List, ast.Dict, ast.Set)) for item in defaults):
            notices.append({"line": node.lineno, "text": "Quality · Avoid using a list, dict, or set as a default argument."})
    elif isinstance(node, ast.ExceptHandler) and node.type is None:
        notices.append({"line": node.lineno, "text": "Quality · Catch a specific error instead of bare except."})
    elif isinstance(node, ast.Dict):
        inspect_dict_keys(node, notices)
    elif isinstance(node, ast.Compare):
        for operator, target in zip(node.ops, node.comparators):
            if isinstance(operator, (ast.Is, ast.IsNot)) and isinstance(target, ast.Constant) and target.value not in (None, True, False):
                notices.append({"line": node.lineno, "text": "Quality · Use == instead of is when comparing text or numbers."})
    inspect_branches(node, notices)


def inspect_python_source(source, filename):
    try:
        tree = ast.parse(source, filename=filename)
        compile(tree, filename, "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
    except SyntaxError as error:
        return [{"line": error.lineno or 1, "text": error.msg, "error": True}]
    notices = []
    for node in ast.walk(tree):
        inspect_node(node, notices)
    notices.sort(key=lambda item: item["line"])
    return notices[:40]


def main():
    started = time.perf_counter()
    errors = 0
    counts = {"security": 0, "quality": 0, "performance": 0, "other": 0}
    checked = 0

    for folder in PYTHON_FOLDERS:
        for path in sorted((ROOT / folder).rglob("*.py")):
            checked += 1
            relative_path = path.relative_to(ROOT).as_posix()
            for notice in inspect_python_source(path.read_text(encoding="utf-8"), relative_path):
                text = notice.get("text", "")
                if notice.get("error"):
                    errors += 1
                elif text.startswith("Security"):
                    counts["security"] += 1
                elif text.startswith("Quality"):
                    counts["quality"] += 1
                elif text.startswith("Performance"):
                    counts["performance"] += 1
                else:
                    counts["other"] += 1
                print(f"{relative_path}:{notice.get('line') or 1} {text}")

    reviews = sum(counts.values())
    elapsed_ms = round((time.perf_counter() - started) * 1000)
    print(
        f"{checked} Python files in {elapsed_ms} ms. {errors} errors. "
        f"{reviews} review hints (security: {counts['security']}, "
        f"quality: {counts['quality']}, performance: {counts['performance']})."
    )
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
