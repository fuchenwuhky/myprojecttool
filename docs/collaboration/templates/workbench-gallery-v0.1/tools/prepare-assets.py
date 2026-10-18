"""下载公开许可素材并制作本预览所需字体子集；不读取账号凭证，不执行下载内容。"""
import concurrent.futures
import hashlib
import json
import re
import tempfile
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(tempfile.gettempdir()) / 'workbench-design-assets'
HEADERS = {'User-Agent': 'myprojecttool-design-research'}


def read_url(url):
    """读取公开 HTTPS 素材，30 秒超时报错；返回原始字节，不打印响应正文。"""
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def sha(data):
    """为本地字节返回 SHA-256，供来源与后续完整性核对使用。"""
    return hashlib.sha256(data).hexdigest()


def github_commit(repository):
    """解析公开仓库 main 提交；只保留 SHA，不使用或输出本机认证。"""
    result = json.loads(read_url(f'https://api.github.com/repos/{repository}/commits/main'))
    return result['sha']


def fetch_icon(spec):
    """下载固定提交的单个 SVG；验证非脚本标记后保存原字节与来源。"""
    name, commit = spec
    url = f'https://raw.githubusercontent.com/lucide-icons/lucide/{commit}/icons/{name}.svg'
    data = read_url(url)
    text = data.decode('utf-8')
    if '<svg' not in text or re.search(r'<script|onload=|https?://(?!www.w3.org)', text):
        raise ValueError('UNEXPECTED_ICON_CONTENT')
    target = ROOT / 'assets' / 'icons' / f'{name}.svg'
    target.write_bytes(data)
    return {'file': str(target.relative_to(ROOT)), 'url': url, 'bytes': len(data), 'sha256': sha(data)}


def collect_characters():
    """收集预览所有手写页面文案，并加入 ASCII；新增文案后需重新生成子集。"""
    characters = set(chr(number) for number in range(32, 127))
    for pattern in ('*.html', '*.js', '*.css'):
        for path in ROOT.rglob(pattern):
            if 'assets' not in path.parts:
                characters.update(path.read_text(encoding='utf-8'))
    return ''.join(sorted(characters))


def make_font(spec, commit, characters):
    """下载固定 Noto 上游并生成改名的 WOFF2 子集；源字库缓存在仓库外。"""
    folder, source_name, target_name, family = spec
    url = f'https://raw.githubusercontent.com/google/fonts/{commit}/ofl/{folder}/{source_name}'
    source = CACHE / f'{commit}-{source_name}'
    if not source.exists():
        source.write_bytes(read_url(url))
    license_url = f'https://raw.githubusercontent.com/google/fonts/{commit}/ofl/{folder}/OFL.txt'
    (ROOT / 'assets' / 'fonts' / f'{folder}-OFL.txt').write_bytes(read_url(license_url))
    font = TTFont(source)
    options = subset.Options()
    options.flavor = 'woff2'
    options.name_IDs = ['*']
    options.name_legacy = True
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=characters)
    subsetter.subset(font)
    for record in font['name'].names:
        if record.nameID in (1, 3, 4, 6, 16, 21):
            replacement = family.replace(' ', '') if record.nameID == 6 else family
            record.string = replacement.encode(record.getEncoding())
    font.flavor = 'woff2'
    target = ROOT / 'assets' / 'fonts' / target_name
    font.save(target)
    data = target.read_bytes()
    return {'file': str(target.relative_to(ROOT)), 'family': family, 'upstream': url,
            'upstreamSha256': sha(source.read_bytes()), 'sha256': sha(data), 'bytes': len(data),
            'subsetCharacters': len(characters), 'license': license_url, 'modified': True}


def main():
    """生成本包图标与字体，保存完整来源；失败不继续冒充素材齐全。"""
    for directory in ('assets/icons', 'assets/fonts', 'assets/images'):
        (ROOT / directory).mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    existing = ROOT / 'assets' / 'upstream.json'
    pins = json.loads(existing.read_text(encoding='utf-8')) if existing.exists() else {}
    icon_commit = pins.get('lucideCommit') or github_commit('lucide-icons/lucide')
    font_commit = pins.get('fontsCommit') or github_commit('google/fonts')
    existing.write_text(json.dumps({'lucideCommit': icon_commit, 'fontsCommit': font_commit,
                                   'status': 'preparing'}, indent=2) + '\n', encoding='utf-8')
    data = (ROOT / 'scripts' / 'data.js').read_text(encoding='utf-8').split('  icons: [', 1)[1]
    names = re.findall(r"\['([a-z0-9-]+)','", data)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
        icons = list(executor.map(fetch_icon, [(name, icon_commit) for name in names]))
    license_url = f'https://raw.githubusercontent.com/lucide-icons/lucide/{icon_commit}/LICENSE'
    (ROOT / 'assets' / 'icons' / 'LICENSE.txt').write_bytes(read_url(license_url))
    specs = [('notosanssc', 'NotoSansSC%5Bwght%5D.ttf', 'workbench-sans.woff2', 'Workbench Sans'),
             ('notoserifsc', 'NotoSerifSC%5Bwght%5D.ttf', 'workbench-serif.woff2', 'Workbench Serif')]
    characters = collect_characters()
    fonts = [make_font(spec, font_commit, characters) for spec in specs]
    manifest = {'lucideCommit': icon_commit, 'fontsCommit': font_commit, 'icons': icons, 'fonts': fonts}
    existing.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'icons': len(icons), 'fonts': fonts}, ensure_ascii=False))


if __name__ == '__main__':
    main()
