import {
  AgentConfigSurfaceRows,
  type AgentConfigPanelSection,
} from "@/features/agents/ui/AgentConfigPanel";
import type { ProfileField } from "@/features/profile/ui/UserProfilePanelFields";
import { Badge } from "@/shared/ui/badge";
import type { NormalizedField, RuntimeConfigSurface } from "@/shared/api/types";

function previewField(value: string): NormalizedField {
  return {
    isRequired: false,
    origin: "harnessDefault",
    overriddenOrigin: null,
    overriddenValue: null,
    value,
    writeVia: { type: "readOnly" },
  };
}

const PROFILE_RUNTIME_PREVIEW: RuntimeConfigSurface = {
  advanced: [
    {
      key: "workingDirectory",
      label: "工作目录",
      origin: "buzzExplicit",
      schemaType: { type: "string" },
      value: "~/Development/buzz",
      writeVia: { type: "readOnly" },
    },
  ],
  extensions: [{ enabled: true, kind: "stdio", name: "Hlink developer tools" }],
  isPreSpawn: false,
  normalized: {
    contextLimit: previewField("200,000"),
    maxOutputTokens: previewField("8,192"),
    mode: previewField("Auto"),
    model: previewField("claude-sonnet-4-20250514"),
    provider: previewField("anthropic"),
    systemPrompt: null,
    thinkingEffort: previewField("High"),
  },
  runtimeId: "goose",
  runtimeLabel: "Goose",
  sources: {
    acpConfigOptions: "available",
    acpNative: "available",
    configFile: "available",
    configFilePath: "~/.config/goose/config.yaml",
    envVars: "notApplicable",
    mcpConfigFilePath: null,
  },
};

const PROFILE_RUNTIME_PREVIEW_FIELDS: ProfileField[] = [
  {
    copyValue: "goose",
    displayValue: "Goose",
    label: "运行时",
    testId: "user-profile-runtime",
  },
  {
    copyValue: "goose acp",
    displayValue: "goose acp",
    label: "ACP 命令",
    testId: "user-profile-acp",
  },
  {
    copyValue: "goose mcp",
    displayValue: "goose mcp",
    label: "MCP 命令",
    testId: "user-profile-mcp",
  },
  {
    displayValue: "是",
    label: "启动时运行",
    testId: "user-profile-start-on-launch",
  },
  {
    displayValue: "仅所有者",
    label: "谁可以发送指令",
    testId: "user-profile-respond-to",
  },
];

const PROFILE_RUNTIME_PREVIEW_DIAGNOSTICS: ProfileField[] = [
  {
    displayNode: (
      <Badge className="normal-case tracking-normal" variant="success">
        运行中
      </Badge>
    ),
    displayValue: "运行中",
    label: "状态",
    testId: "user-profile-agent-status",
  },
];

function appendMissingPreviewFields(
  fields: ProfileField[],
  previewFields: ProfileField[],
) {
  const existingLabels = new Set(fields.map((field) => field.label));
  return [
    ...fields,
    ...previewFields.filter((field) => !existingLabels.has(field.label)),
  ];
}

export function fillRuntimePreviewFields(fields: ProfileField[]) {
  return appendMissingPreviewFields(fields, PROFILE_RUNTIME_PREVIEW_FIELDS);
}

export function fillRuntimePreviewDiagnostics(fields: ProfileField[]) {
  return appendMissingPreviewFields(
    fields,
    PROFILE_RUNTIME_PREVIEW_DIAGNOSTICS,
  );
}

export function UserProfileRuntimePreviewNotice() {
  return (
    <div
      className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-3 py-2.5"
      data-testid="user-profile-runtime-preview-notice"
    >
      <p className="text-sm font-medium text-foreground">
        预览运行时数据
      </p>
      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
        暂存不包含所有生产运行时细节。下方的缺失值使用示例数据。
      </p>
    </div>
  );
}

export function UserProfileConfigPreview({
  onEdit,
  sections,
}: {
  onEdit?: () => void;
  sections: readonly AgentConfigPanelSection[];
}) {
  return (
    <div data-testid="user-profile-runtime-preview">
      <AgentConfigSurfaceRows
        advancedMode="flat"
        data={PROFILE_RUNTIME_PREVIEW}
        onEdit={onEdit}
        sections={sections}
      />
    </div>
  );
}
