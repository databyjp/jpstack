import type { ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import { getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import {
	Markdown,
	matchesKey,
	truncateToWidth,
	visibleWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import type { ResolvedCoordinatorProposal } from "./models.ts";

export interface PlanOverlayInput {
	title: string;
	planPath: string;
	markdown: string;
}

export interface PlanApprovalInput {
	title: string;
	markdown: string;
	proposal: ResolvedCoordinatorProposal;
}

export type PlanApprovalDecision = "accept-switch" | "accept-keep" | "continue";

interface ApprovalChoice {
	value: PlanApprovalDecision;
	label: string;
}

function frameLines(
	innerLines: readonly string[],
	width: number,
	theme: Theme,
): string[] {
	if (width < 4) {
		return innerLines.map((line) => truncateToWidth(line, Math.max(1, width)));
	}
	const innerWidth = width - 2;
	const border = (value: string) => theme.fg("borderMuted", value);
	const horizontal = "─".repeat(innerWidth);
	const framed = innerLines.map((line) => {
		const clipped = truncateToWidth(line, innerWidth);
		const pad = " ".repeat(Math.max(0, innerWidth - visibleWidth(clipped)));
		return `${border("│")}${clipped}${pad}${border("│")}`;
	});
	return [border(`┌${horizontal}┐`), ...framed, border(`└${horizontal}┘`)];
}

function dividerLine(innerWidth: number, theme: Theme): string {
	return theme.fg("borderMuted", "─".repeat(Math.max(1, innerWidth)));
}

function buildApprovalChoices(
	proposal: ResolvedCoordinatorProposal,
): ApprovalChoice[] {
	if (proposal.hasSwitchOption) {
		return [
			{
				value: "accept-switch",
				label: `Accept plan + switch to ${proposal.proposedLabel}`,
			},
			{
				value: "accept-keep",
				label: `Accept plan + keep ${proposal.currentLabel}`,
			},
			{
				value: "continue",
				label: "Continue planning (do not approve yet)",
			},
		];
	}

	return [
		{
			value: "accept-keep",
			label: `Accept plan (keep ${proposal.currentLabel})`,
		},
		{
			value: "continue",
			label: "Continue planning (do not approve yet)",
		},
	];
}

export async function showPlanOverlay(
	ctx: ExtensionContext,
	input: PlanOverlayInput,
): Promise<void> {
	if (ctx.mode !== "tui") {
		ctx.ui.notify(input.markdown, "info");
		return;
	}

	await ctx.ui.custom<void>(
		(tui, theme, _keybindings, done) => {
			const markdownView = new Markdown(input.markdown, 1, 0, getMarkdownTheme());
			let scrollOffset = 0;
			let cachedWidth: number | undefined;
			let cachedBody: string[] = [];

			const getBodyLines = (innerWidth: number): string[] => {
				if (cachedWidth !== innerWidth) {
					cachedWidth = innerWidth;
					cachedBody = [...markdownView.render(innerWidth)];
				}
				return cachedBody;
			};

			const getViewportHeight = (): number => {
				const rows = tui.terminal.rows || 30;
				const overlayBudget = Math.floor(rows * 0.85);
				// 2 borders + 2 header lines + 2 dividers + 1 footer line = 7 chrome rows.
				return Math.max(6, overlayBudget - 7);
			};

			const clampScroll = (totalLines: number, viewportHeight: number): number => {
				const maxOffset = Math.max(0, totalLines - viewportHeight);
				if (scrollOffset > maxOffset) scrollOffset = maxOffset;
				if (scrollOffset < 0) scrollOffset = 0;
				return maxOffset;
			};

			return {
				capturesViewportInput: true,
				render(width: number): string[] {
					const innerWidth = Math.max(10, width - 2);
					const body = getBodyLines(innerWidth);
					const viewportHeight = getViewportHeight();
					const maxOffset = clampScroll(body.length, viewportHeight);
					const visibleBody = body.slice(
						scrollOffset,
						scrollOffset + viewportHeight,
					);

					const scrollBadge =
						maxOffset > 0
							? ` [${scrollOffset + 1}-${Math.min(body.length, scrollOffset + viewportHeight)}/${body.length}]`
							: "";
					const headerTitle = ` ${theme.fg("accent", theme.bold(input.title))}${theme.fg("dim", scrollBadge)}`;
					const headerPath = ` ${theme.fg("dim", `${input.planPath} · active in session context`)}`;
					const footer = ` ${theme.fg("dim", "↑↓/jk scroll · PgUp/PgDn page · g/G top/bottom · Esc/Alt+P close · /woodhouse-plan clear")}`;

					return frameLines(
						[
							headerTitle,
							headerPath,
							dividerLine(innerWidth, theme),
							...visibleBody,
							dividerLine(innerWidth, theme),
							footer,
						],
						width,
						theme,
					);
				},
				handleInput(data: string): void {
					if (
						matchesKey(data, "escape") ||
						matchesKey(data, "ctrl+c") ||
						matchesKey(data, "alt+p") ||
						data === "q"
					) {
						done();
						return;
					}

					const viewportHeight = getViewportHeight();
					const pageStep = Math.max(3, Math.floor(viewportHeight * 0.8));
					const maxOffset = Math.max(0, cachedBody.length - viewportHeight);

					if (matchesKey(data, "down") || data === "j") {
						scrollOffset = Math.min(maxOffset, scrollOffset + 1);
					} else if (matchesKey(data, "up") || data === "k") {
						scrollOffset = Math.max(0, scrollOffset - 1);
					} else if (matchesKey(data, "pageDown") || matchesKey(data, "ctrl+d")) {
						scrollOffset = Math.min(maxOffset, scrollOffset + pageStep);
					} else if (matchesKey(data, "pageUp") || matchesKey(data, "ctrl+u")) {
						scrollOffset = Math.max(0, scrollOffset - pageStep);
					} else if (data === "g") {
						scrollOffset = 0;
					} else if (data === "G") {
						scrollOffset = maxOffset;
					} else {
						return;
					}

					tui.requestRender();
				},
				invalidate(): void {
					cachedWidth = undefined;
					cachedBody = [];
					markdownView.invalidate();
				},
			};
		},
		{
			overlay: true,
			overlayOptions: {
				anchor: "center",
				width: "80%",
				minWidth: 50,
				maxHeight: "85%",
			},
		},
	);
}

export async function promptPlanApproval(
	ctx: ExtensionContext,
	input: PlanApprovalInput,
): Promise<PlanApprovalDecision> {
	if (!ctx.hasUI) return "continue";

	const choices = buildApprovalChoices(input.proposal);
	if (ctx.mode !== "tui") {
		const summary = input.proposal.rationale
			? `${input.title}: ${input.proposal.rationale}`
			: input.title;
		const selected = await ctx.ui.select(
			`Approve plan: ${summary}`,
			choices.map((choice) => choice.label),
		);
		return choices.find((choice) => choice.label === selected)?.value ?? "continue";
	}

	const decision = await ctx.ui.custom<PlanApprovalDecision>(
		(tui, theme, _keybindings, done) => {
			const markdownView = new Markdown(input.markdown, 1, 0, getMarkdownTheme());
			let selectedIndex = 0;
			let scrollOffset = 0;
			let cachedWidth: number | undefined;
			let cachedBody: string[] = [];

			const getBodyLines = (innerWidth: number): string[] => {
				if (cachedWidth !== innerWidth) {
					cachedWidth = innerWidth;
					cachedBody = [...markdownView.render(innerWidth)];
				}
				return cachedBody;
			};

			const buildMetaLines = (innerWidth: number): string[] => {
				const wrapWidth = Math.max(12, innerWidth - 2);
				const lines: string[] = [];
				const coordinatorLine = input.proposal.hasSwitchOption
					? `Coordinator: ${input.proposal.proposedLabel} (current: ${input.proposal.currentLabel})`
					: `Coordinator: ${input.proposal.currentLabel}`;
				for (const wrapped of wrapTextWithAnsi(
					theme.fg("accent", coordinatorLine),
					wrapWidth,
				)) {
					lines.push(` ${wrapped}`);
				}
				if (input.proposal.rationale) {
					for (const wrapped of wrapTextWithAnsi(
						theme.fg("muted", `Rationale: ${input.proposal.rationale}`),
						wrapWidth,
					)) {
						lines.push(` ${wrapped}`);
					}
				}
				if (input.proposal.fallbackNote) {
					for (const wrapped of wrapTextWithAnsi(
						theme.fg("warning", input.proposal.fallbackNote),
						wrapWidth,
					)) {
						lines.push(` ${wrapped}`);
					}
				}
				return lines;
			};

			const getViewportHeight = (fixedChromeRows: number): number => {
				const rows = tui.terminal.rows || 32;
				const overlayBudget = Math.floor(rows * 0.88);
				return Math.max(5, overlayBudget - fixedChromeRows);
			};

			let lastViewportHeight = 10;

			return {
				capturesViewportInput: true,
				render(width: number): string[] {
					const innerWidth = Math.max(16, width - 2);
					const body = getBodyLines(innerWidth);
					const metaLines = buildMetaLines(innerWidth);
					const choiceLines = choices.map((choice, index) => {
						const active = index === selectedIndex;
						const prefix = active ? " ▶ " : "   ";
						const styled = active
							? theme.fg("accent", theme.bold(choice.label))
							: theme.fg("text", choice.label);
						return `${prefix}${styled}`;
					});

					// 2 borders + 1 header + 3 dividers + meta + choices + 1 footer.
					const chromeRows = 7 + metaLines.length + choiceLines.length;
					lastViewportHeight = getViewportHeight(chromeRows);
					const maxOffset = Math.max(0, body.length - lastViewportHeight);
					if (scrollOffset > maxOffset) scrollOffset = maxOffset;
					if (scrollOffset < 0) scrollOffset = 0;

					const visibleBody = body.slice(
						scrollOffset,
						scrollOffset + lastViewportHeight,
					);
					const scrollBadge =
						maxOffset > 0
							? ` [${scrollOffset + 1}-${Math.min(body.length, scrollOffset + lastViewportHeight)}/${body.length}]`
							: "";

					return frameLines(
						[
							` ${theme.fg("accent", theme.bold(`Approve plan: ${input.title}`))}${theme.fg("dim", scrollBadge)}`,
							dividerLine(innerWidth, theme),
							...visibleBody,
							dividerLine(innerWidth, theme),
							...metaLines,
							dividerLine(innerWidth, theme),
							...choiceLines,
							` ${theme.fg("dim", "↑↓ choose · Enter confirm · PgUp/PgDn or j/k scroll plan · Esc keep planning")}`,
						],
						width,
						theme,
					);
				},
				handleInput(data: string): void {
					if (matchesKey(data, "escape") || matchesKey(data, "ctrl+c")) {
						done("continue");
						return;
					}
					if (matchesKey(data, "return")) {
						done(choices[selectedIndex]?.value ?? "continue");
						return;
					}

					const maxOffset = Math.max(0, cachedBody.length - lastViewportHeight);
					const pageStep = Math.max(3, Math.floor(lastViewportHeight * 0.8));

					if (matchesKey(data, "up")) {
						selectedIndex = (selectedIndex - 1 + choices.length) % choices.length;
					} else if (matchesKey(data, "down")) {
						selectedIndex = (selectedIndex + 1) % choices.length;
					} else if (matchesKey(data, "pageDown") || matchesKey(data, "ctrl+d")) {
						scrollOffset = Math.min(maxOffset, scrollOffset + pageStep);
					} else if (matchesKey(data, "pageUp") || matchesKey(data, "ctrl+u")) {
						scrollOffset = Math.max(0, scrollOffset - pageStep);
					} else if (data === "j") {
						scrollOffset = Math.min(maxOffset, scrollOffset + 1);
					} else if (data === "k") {
						scrollOffset = Math.max(0, scrollOffset - 1);
					} else {
						return;
					}

					tui.requestRender();
				},
				invalidate(): void {
					cachedWidth = undefined;
					cachedBody = [];
					markdownView.invalidate();
				},
			};
		},
		{
			overlay: true,
			overlayOptions: {
				anchor: "center",
				width: "82%",
				minWidth: 54,
				maxHeight: "88%",
			},
			blocked: {
				kind: "question",
				message: "Approve Woodhouse plan?",
			},
		},
	);

	return decision ?? "continue";
}
