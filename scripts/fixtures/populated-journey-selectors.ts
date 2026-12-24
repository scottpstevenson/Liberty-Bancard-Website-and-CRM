/** Real operator controls across Pipeline's board, desktop list and phone cards.
 * privateStage3Browser still requires visible geometry and a stable pointer hit. */
export function populatedDealOpenSelector(id:number){
 if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid fixture deal');
 return `[data-testid="button-open-deal-${id}"],[data-testid="list-row-deal-${id}"],[data-testid="mobile-open-deal-${id}"]`;
}
export function populatedDealVisibleExpression(id:number){
 return `[...document.querySelectorAll(${JSON.stringify(populatedDealOpenSelector(id))})].some(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&!el.disabled&&getComputedStyle(el).visibility!=='hidden';})`;
}
