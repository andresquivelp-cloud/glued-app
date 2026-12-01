// Sales · Budget table, lined up with the "Altura Budget rethink" canvas (Dec 1, Andrés).
// The table's styles live in the sealed bundle as SB2_CSS (sales_budget.js). These rules are added to the end of that
// stylesheet when the page is served, so they hold across bundle rebuilds. Once the same rules (with the marker below)
// are in sales_budget.js itself, this file adds nothing and can be deleted.
//
// What it fixes:
// 1. Rows, section bars and the header are sized the way the canvas sizes them (64px plus the 1px line, not 64px with
//    the line inside). Everything in a row was sitting half a pixel off centre; now it sits on whole pixels.
// 2. Desktop columns are the canvas's: 84 / 124 / 100 / 96 / 40.
// 3. One 28px slot for the logo or photo. Every name starts on the same line, logo rows and photo rows alike
//    (desktop: 86px in, they were 82 and 88; phone: 76px in). Invoices inside a person start 132px in on desktop,
//    as on the canvas (was 142).
// 4. A section's total ends on the Amount column and its + sits over the ··· buttons
//    (desktop: they were 12px and 8px off; phone: 8px and 4px).
// 5. A late row stays white. The red circle, tag and date say it is late.
// 6. Phone: the hover notes on the paid circles are off. Hidden, they still made the table 60px wider than the screen,
//    so it could be dragged sideways.
const MARK = "/* sb2-polish v1 */";

export const BUDGET_TABLE_CSS = `
${MARK}
.sb2 .sb2-r,.sb2 .sb2-sec,.sb2 .sb2-sec2{box-sizing:content-box}
.sb2 .sb2-late{background:none}
.sb2 .sb2-c1>.sb2-cv,.sb2 .sb2-c1>.sb2-cv0{flex:none}
.sb2 .sb2-c1>.sb2-logo,.sb2 .sb2-c1>.sb2-mono:not(.sb2-pp){margin:0 3px}
.sb2 .sb2-c1>svg{flex:none;margin:0 6px}
.sb2:not(.ph) .sb2-in{min-width:860px}
.sb2:not(.ph) .sb2-r{grid-template-columns:minmax(0,1fr) 84px 124px 100px 96px 40px}
.sb2:not(.ph) .sb2-c1>.sb2-cv,.sb2:not(.ph) .sb2-c1>.sb2-cv0{margin-right:-2px}
.sb2:not(.ph) .sb2-it .sb2-c1{padding-left:56px}
.sb2:not(.ph) .sb2-cst{display:flex;align-items:center}
.sb2:not(.ph) .sb2-sec{padding-right:20px}
.sb2:not(.ph) .sb2-sec .sb2-st{margin-right:4px}
.sb2:not(.ph) .sb2-empty{padding-left:48px}
.sb2.ph .sb2-c1{gap:8px}
.sb2.ph .sb2-c1>.sb2-cv,.sb2.ph .sb2-c1>.sb2-cv0{width:20px}
.sb2.ph .sb2-sec{padding-right:2px}
.sb2.ph .sb2-sec .sb2-st{margin-right:-4px}
.sb2.ph .sb2-empty{padding-left:40px}
.sb2.ph .sb2-tip{display:none}
`;

const OPEN = "const SB2_CSS = `";

// Adds the rules to the end of SB2_CSS. Leaves the page alone if the stylesheet is not where it is expected.
export function withBudgetPolish(html: string): string {
  const a = html.indexOf(OPEN);
  if (a < 0) return html;
  const b = html.indexOf("`;", a + OPEN.length);
  if (b < 0 || html.slice(a, b).includes(MARK)) return html;
  return html.slice(0, b) + BUDGET_TABLE_CSS + html.slice(b);
}
