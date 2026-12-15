export const THINKING_LEVELS = [
	"off",
	"minimal",
	"low",
	"medium",
	"high",
	"xhigh",
	"max",
] as const;

export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export interface ModelLike {
	provider: string;
	id: string;
	reasoning?: boolean;
}

export interface ScopedModelLike<TModel extends ModelLike = ModelLike> {
	model: TModel;
	thinkingLevel?: ThinkingLevel;
}

export interface CoordinatorProposalInput<TModel extends ModelLike = ModelLike> {
	scopedModels: readonly ScopedModelLike<TModel>[];
	currentModel: TModel | undefined;
	currentThinkingLevel: ThinkingLevel;
	recommendedModel?: string;
	recommendedThinking?: string;
	rationale?: string;
}

export interface ResolvedCoordinatorProposal<TModel extends ModelLike = ModelLike> {
	hasSwitchOption: boolean;
	targetModel: TModel | undefined;
	targetThinkingLevel: ThinkingLevel;
	currentLabel: string;
	proposedLabel: string;
	rationale: string;
	fallbackNote?: string;
}

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
	return (
		typeof value === "string" &&
		(THINKING_LEVELS as readonly string[]).includes(value)
	);
}

export function formatModelRef(model: ModelLike | undefined): string {
	return model ? `${model.provider}/${model.id}` : "(none)";
}

export function formatScopedCandidates(
	scopedModels: readonly ScopedModelLike[],
): string {
	if (scopedModels.length === 0) {
		return "No scoped models are configured (enabledModels is unset). Leave recommended_model unset so the session keeps its current model.";
	}

	return scopedModels
		.map((entry) => {
			const ref = formatModelRef(entry.model);
			const details: string[] = [];
			if (entry.thinkingLevel) {
				details.push(`pinned thinking: ${entry.thinkingLevel}`);
			} else if (entry.model.reasoning === false) {
				details.push("non-reasoning");
			}
			return details.length > 0 ? `- ${ref} (${details.join(", ")})` : `- ${ref}`;
		})
		.join("\n");
}

function findScopedModel<TModel extends ModelLike>(
	scopedModels: readonly ScopedModelLike<TModel>[],
	requested: string,
): ScopedModelLike<TModel> | undefined {
	const normalized = requested.trim().toLowerCase();
	if (!normalized) return undefined;

	const exactRef = scopedModels.find(
		(entry) => formatModelRef(entry.model).toLowerCase() === normalized,
	);
	if (exactRef) return exactRef;

	const idMatches = scopedModels.filter(
		(entry) => entry.model.id.toLowerCase() === normalized,
	);
	return idMatches.length === 1 ? idMatches[0] : undefined;
}

function sameModel(a: ModelLike | undefined, b: ModelLike | undefined): boolean {
	if (!a || !b) return false;
	return a.provider === b.provider && a.id === b.id;
}

export function resolveCoordinatorProposal<TModel extends ModelLike>(
	input: CoordinatorProposalInput<TModel>,
): ResolvedCoordinatorProposal<TModel> {
	const currentLabel = `${formatModelRef(input.currentModel)} (${input.currentThinkingLevel})`;
	const rationale = input.rationale?.replace(/\s+/g, " ").trim() || "";
	const requestedModel = input.recommendedModel?.trim();
	const requestedThinking = isThinkingLevel(input.recommendedThinking)
		? input.recommendedThinking
		: undefined;

	if (input.scopedModels.length === 0) {
		const fallbackNote = requestedModel
			? `No scoped models configured; ignoring "${requestedModel}" and keeping current settings.`
			: undefined;
		return {
			hasSwitchOption: false,
			targetModel: input.currentModel,
			targetThinkingLevel: input.currentThinkingLevel,
			currentLabel,
			proposedLabel: currentLabel,
			rationale,
			fallbackNote,
		};
	}

	let matchedEntry: ScopedModelLike<TModel> | undefined;
	let fallbackNote: string | undefined;

	if (requestedModel) {
		matchedEntry = findScopedModel(input.scopedModels, requestedModel);
		if (!matchedEntry) {
			fallbackNote = `"${requestedModel}" is not in the session's scoped models; keeping current model.`;
		}
	}

	const targetModel = matchedEntry?.model ?? input.currentModel;
	let targetThinkingLevel: ThinkingLevel;
	if (targetModel?.reasoning === false) {
		targetThinkingLevel = "off";
	} else if (requestedThinking) {
		targetThinkingLevel = requestedThinking;
	} else if (matchedEntry?.thinkingLevel) {
		targetThinkingLevel = matchedEntry.thinkingLevel;
	} else {
		targetThinkingLevel = input.currentThinkingLevel;
	}

	const proposedLabel = `${formatModelRef(targetModel)} (${targetThinkingLevel})`;
	const modelChanged =
		targetModel !== undefined && !sameModel(targetModel, input.currentModel);
	const thinkingChanged = targetThinkingLevel !== input.currentThinkingLevel;
	const hasSwitchOption =
		targetModel !== undefined && (modelChanged || thinkingChanged);

	return {
		hasSwitchOption,
		targetModel,
		targetThinkingLevel,
		currentLabel,
		proposedLabel,
		rationale,
		fallbackNote,
	};
}
