/**
 * C02 草案空态收起：仅在真实区块确实替换该空态时收起对应卡片，不隐藏其它页面的真实空态。
 */

/** 收起注入区块所在的那一个草案空态卡片；没有该卡片时不做任何隐藏。 */
function c02HideDraftEmpty(block) {
  if (!block) return;
  var card = block.closest ? block.closest('.empty-state-card') : null;
  if (card && card !== block) {
    card.style.display = 'none';
    return;
  }
  var previous = block.previousElementSibling;
  if (previous && previous.classList && previous.classList.contains('empty-state-card')) {
    previous.style.display = 'none';
  }
}
