/**
 * C02 空态隐藏：注入真实数据后，只收起“暂无/尚未”的标题与紧邻说明，不动页面容器。
 */

/** 收起承载真实数据后仍然存在的草案空态；只处理标题本身与紧邻说明。 */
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
    heading.style.display = 'none';
    var next = heading.nextElementSibling;
    if (!next || next.querySelector('[id^="c02-"]')) continue;
    if (next.textContent.length <= 200) next.style.display = 'none';
  }
}
