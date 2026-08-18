/**
 * Tier-1 buzz-agent model-tuning UI fields.
 *
 * Extracted from CreateAgentDialogSections.tsx (deleted in B5/#1667) to avoid
 * coupling tuning knobs to a legacy create-dialog.  Imported by
 * PersonaAdvancedFields and EditAgentAdvancedFields.
 */
import * as React from "react";
import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/lib/cn";
import type { EnvVarsValue } from "./EnvVarsEditor";
import type { NumericDescriptor } from "../lib/agentConfigCore";
import { numericTuningPlaceholder } from "../lib/agentConfigCore";
import {
  AgentDropdownSelect,
  type AgentDropdownOption,
} from "./agentConfigControls";
import {
  BUZZ_AGENT_THINKING_EFFORT,
  BUZZ_AGENT_THINKING_EFFORT_VALUES,
  getProviderEffortConfig,
} from "./buzzAgentConfig";

/**
 * Shared effort-select dropdown for the `BUZZ_AGENT_THINKING_EFFORT` env var.
 *
 * Used by both `BuzzAgentModelTuningFields` (per-agent/persona dialogs) and
 * `AgentDefaultsSettingsCard` (global defaults settings card) to ensure a
 * single rendering surface for this control.
 *
 * The caller is responsible for the auto-clear `useEffect` that resets the
 * value when the provider/model changes — `useEffortAutoClear` is provided for
 * that purpose. Keeping the effect in the parent avoids coupling the dropdown
 * render to its parent's state update mechanism (which differs between the
 * env-vars map pattern and the `setConfig` pattern).
 */
export function EffortSelectField({
  currentEffort,
  disabled = false,
  emptyOptionLabel,
  effortDefault,
  effortValid,
  fieldClassName,
  htmlFor,
  inheritedEffort,
  inheritFallbackLabel,
  label,
  labelClassName,
  onChange,
  placeholderClassName,
  selectClassName,
  showUnavailableOptions = true,
  testId,
  useCustomSelect = false,
}: {
  /** Current effort value from env vars ("" = inherit). */
  currentEffort: string;
  /** Disable the dropdown. */
  disabled?: boolean;
  /** Optional replacement label for the empty/inherit option. */
  emptyOptionLabel?: string;
  /** Semantic default for this provider/model combination, or null for manual-budget. */
  effortDefault: string | null;
  /** Valid effort values for this provider/model. */
  effortValid: ReadonlyArray<string>;
  /** Optional class override for the field wrapper. */
  fieldClassName?: string;
  /** `htmlFor` attribute for the label element. */
  htmlFor: string;
  /** Inherited effort from a higher-precedence layer (shown in the Inherit option label). */
  inheritedEffort?: string;
  /**
   * Label for the "Inherit" option when no inherited effort is set and the model
   * has a semantic default (i.e. `effortDefault !== null`).
   *
   * Defaults to `"Inherit"`.
   *
   * Per-agent callers (BuzzAgentModelTuningFields) pass `"Inherit (agent default)"`
   * to preserve the label that appeared before this component was extracted.
   *
   * The global-defaults card (AgentDefaultsSettingsCard) passes
   * `"Default (<effort>)"` when a semantic default exists and nothing is baked
   * in — so OSS users see "Default (medium)" rather than bare "Inherit".
   */
  inheritFallbackLabel?: string;
  /** Label text for the dropdown. */
  label: string;
  /** Optional class override for the label. */
  labelClassName?: string;
  /** Called when the user selects a new value. */
  onChange: (value: string) => void;
  /** Optional class override for placeholder text. */
  placeholderClassName?: string;
  /** Optional class override for the select/trigger. */
  selectClassName?: string;
  /** When false, hide effort values that are not valid for the provider/model. */
  showUnavailableOptions?: boolean;
  /** data-testid attribute for the select element. */
  testId: string;
  /** Render the polished app dropdown instead of the native select. */
  useCustomSelect?: boolean;
}) {
  const inheritLabel = inheritedEffort
    ? `继承（${inheritedEffort}）`
    : effortDefault === null
      ? "继承（默认）"
      : (inheritFallbackLabel ?? "继承");
  const effortOptions: AgentDropdownOption[] = [
    { label: emptyOptionLabel ?? inheritLabel, value: "" },
    ...BUZZ_AGENT_THINKING_EFFORT_VALUES.flatMap((v) => {
      const isValid = (effortValid as readonly string[]).includes(v);
      if (!showUnavailableOptions && !isValid) return [];
      const isDefault = v === effortDefault;
      return [
        {
          disabled: !isValid,
          label: isDefault ? `${v}（默认）` : v,
          value: v,
        },
      ];
    }),
  ];

  return (
    <div className={cn("space-y-1.5", fieldClassName)}>
      <label
        className={cn("text-sm font-medium", labelClassName)}
        htmlFor={htmlFor}
      >
        {label}
      </label>
      {useCustomSelect ? (
        <AgentDropdownSelect
          className={selectClassName}
          disabled={disabled}
          id={htmlFor}
          onValueChange={onChange}
          options={effortOptions}
          placeholderClassName={placeholderClassName}
          placeholderValue={emptyOptionLabel ? "" : undefined}
          testId={testId}
          value={currentEffort}
        />
      ) : (
        <select
          className={cn(
            "flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs disabled:cursor-not-allowed disabled:opacity-60",
            selectClassName,
          )}
          data-testid={testId}
          disabled={disabled}
          id={htmlFor}
          onChange={(event) => onChange(event.target.value)}
          value={currentEffort}
        >
          {effortOptions.map((option) => (
            <option
              disabled={option.disabled}
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/**
 * Auto-clear hook: resets `BUZZ_AGENT_THINKING_EFFORT` to "" (Inherit) when
 * the current value is no longer valid for the new provider/model.
 *
 * Call this in any component that renders `EffortSelectField` and owns the
 * effort env var. `onClear` is called with `""` when the current value is
 * invalid; it should delete the key from the env-vars map.
 *
 * `onClear` is intentionally excluded from deps — it is recreated each render
 * and adding it would cause infinite loops; the effect fires on valid-set
 * changes only.
 */
export function useEffortAutoClear({
  currentEffort,
  effortValid,
  onClear,
}: {
  currentEffort: string;
  effortValid: ReadonlyArray<string>;
  onClear: () => void;
}): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: onClear excluded intentionally — see comment above
  React.useEffect(() => {
    if (
      currentEffort !== "" &&
      !(effortValid as readonly string[]).includes(currentEffort)
    ) {
      onClear();
    }
  }, [effortValid, currentEffort]);
}

export type { NumericDescriptor };

const NUMERIC_KIND_LABELS: Record<NumericDescriptor["kind"], string> = {
  maxOutputTokens: "最大输出令牌数",
  contextLimit: "上下文限制",
  maxRounds: "最大轮数",
};

const NUMERIC_KIND_DESCRIPTIONS: Record<NumericDescriptor["kind"], string> = {
  maxOutputTokens: "LLM 每次响应可生成的最大令牌数。留空以继承。",
  contextLimit: "交接前跟踪的最大上下文窗口令牌数。留空以继承。",
  maxRounds: "每回合最大的 LLM + 工具调用轮数。0 = 无限制。留空以继承。",
};

const NUMERIC_KIND_TEST_IDS: Record<NumericDescriptor["kind"], string> = {
  maxOutputTokens: "numeric-max-output-tokens-input",
  contextLimit: "numeric-context-limit-input",
  maxRounds: "numeric-max-rounds-input",
};

/**
 * Input `min` attribute per numeric kind.
 *
 * - `maxOutputTokens` / `contextLimit`: minimum 1 — the buzz-agent runtime
 *   rejects 0 for these fields (crates/buzz-agent/src/config.rs:921-928).
 * - `maxRounds`: 0 is valid (means unlimited).
 */
export const NUMERIC_KIND_MIN: Record<NumericDescriptor["kind"], number> = {
  maxOutputTokens: 1,
  contextLimit: 1,
  maxRounds: 0,
};

/**
 * Descriptor-driven numeric tuning inputs.
 *
 * Renders a grid of number inputs for every numeric descriptor in `descriptors`.
 * Label and help text are keyed by descriptor kind — the same copy renders on
 * both the global defaults surface and per-agent dialogs.
 */
export function NumericTuningFields({
  descriptors,
  envVars,
  inheritedEnvVars,
  onEnvVarChange,
}: {
  /** Numeric descriptors to render. Empty array → renders nothing. */
  descriptors: NumericDescriptor[];
  envVars: EnvVarsValue;
  inheritedEnvVars: EnvVarsValue;
  onEnvVarChange: (key: string, value: string) => void;
}) {
  if (descriptors.length === 0) return null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {descriptors.map((d) => {
        const key = d.currentPersistence.key;
        const label = NUMERIC_KIND_LABELS[d.kind];
        const description = NUMERIC_KIND_DESCRIPTIONS[d.kind];
        const testId = NUMERIC_KIND_TEST_IDS[d.kind];
        const inheritedVal = inheritedEnvVars[key];
        return (
          <div className="space-y-1.5" key={key}>
            <label className="text-sm font-medium" htmlFor={testId}>
              {label}
            </label>
            <Input
              aria-describedby={`help-${testId}`}
              autoComplete="off"
              data-testid={testId}
              id={testId}
              inputMode="numeric"
              min={NUMERIC_KIND_MIN[d.kind]}
              onChange={(event) => onEnvVarChange(key, event.target.value)}
              placeholder={numericTuningPlaceholder(inheritedVal)}
              step="1"
              type="number"
              value={envVars[key] ?? ""}
            />
            <p className="text-xs text-muted-foreground" id={`help-${testId}`}>
              {description}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function BuzzAgentModelTuningFields({
  envVars,
  inheritedEnvVars,
  model,
  onEnvVarChange,
  provider,
}: {
  envVars: EnvVarsValue;
  inheritedEnvVars: EnvVarsValue;
  /** Active LLM model (optional) — used with `provider` for effort filtering. */
  model?: string;
  onEnvVarChange: (key: string, value: string) => void;
  /** Active LLM provider id (optional) — used for effort filtering + default labels. */
  provider?: string;
}) {
  const effortConfig = getProviderEffortConfig(provider ?? "", model);
  const { validValues: effortValid, defaultValue: effortDefault } =
    effortConfig;

  const currentEffort = envVars[BUZZ_AGENT_THINKING_EFFORT] ?? "";
  useEffortAutoClear({
    currentEffort,
    effortValid,
    onClear: () => onEnvVarChange(BUZZ_AGENT_THINKING_EFFORT, ""),
  });

  return (
    <div className="space-y-4">
      <p className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
        buzz-agent 模型调优
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Thinking / Effort */}
        <div className="space-y-1.5">
          <EffortSelectField
            currentEffort={currentEffort}
            effortDefault={effortDefault}
            effortValid={effortValid}
            htmlFor="ba-thinking-effort"
            inheritedEffort={inheritedEnvVars[BUZZ_AGENT_THINKING_EFFORT]}
            inheritFallbackLabel="继承（智能体默认值）"
            label="思考 / 推理强度"
            onChange={(value) =>
              onEnvVarChange(BUZZ_AGENT_THINKING_EFFORT, value)
            }
            testId="ba-thinking-effort-select"
          />
          <p
            className="text-xs text-muted-foreground"
            id="help-ba-thinking-effort"
          >
            控制 LLM 每回合应用的推理强度。留空以继承全局或智能体默认值。
          </p>
        </div>
      </div>
    </div>
  );
}
