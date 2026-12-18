import type { ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import { getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import {
	Markdown,
	matchesKey,
	truncateToWidth,
	visibleWidth,
} from "@earendil-works/pi-tui";

export interface PlanOverlayInput {
	title: string;
	planPath: string;
	markdown: string;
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
