function commandLooksLikePath(command: string) {
  const trimmed = command.trim();
  return (
    trimmed.startsWith(".") ||
    trimmed.startsWith("~") ||
    trimmed.includes("/") ||
    trimmed.includes("\\")
  );
}

export function describeResolvedCommand(command: string, resolvedPath: string) {
  const normalized = resolvedPath.replace(/\\/g, "/");

  if (normalized.includes("/target/release/")) {
    return "工作区发布构建";
  }
  if (normalized.includes("/target/debug/")) {
    return "工作区调试构建";
  }

  if (commandLooksLikePath(command)) {
    return "自定义命令";
  }

  return "已安装到 PATH";
}

export function describeLogFile(path: string) {
  const normalized = path.replace(/\\/g, "/");
  const basename = normalized.split("/").pop() ?? path;

  if (!basename.endsWith(".log")) {
    return "本地运行框架日志";
  }

  const stem = basename.slice(0, -4);
  if (stem.length <= 18) {
    return basename;
  }

  return `${stem.slice(0, 8)}…${stem.slice(-6)}.log`;
}
