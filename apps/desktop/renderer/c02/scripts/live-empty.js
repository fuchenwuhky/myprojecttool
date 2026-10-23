/**
 * C02 空态隐藏：注入真实数据后，把草案的“暂无/尚未”空态收起来。
 */

/** 注入真实区块后隐藏草案空态；保留承载真实数据的区块。 */
function c02HideDraftEmpty() {
  var cards = document.querySelectorAll('.empty-state-card');
  for (var i = 0; i < cards.length; i += 1) {
    if (cards[i].id === 'c02-records-page-done' || cards[i].querySelector('[id^="c02-"]')) continue;
    cards[i].style.display = 'none';
  }
  var headings = document.querySelectorAll('h2');
  for (var j = 0; j < headings.length; j += 1) {
    var heading = headings[j];
    if (!/暂无数据|尚未/.test(heading.textContent)) continue;
    var section = heading.parentElement;
    if (!section) continue;
    for (var k = 0; k < section.children.length; k += 1) {
      var child = section.children[k];
      if (child.querySelector && child.querySelector('[id^="c02-"]')) continue;
      child.style.display = 'none';
    }
  }
}
