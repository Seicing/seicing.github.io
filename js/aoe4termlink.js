/* =====================================================================
 * aoe4termlink.js  v2
 * 帝国时代4 —— 「更新日志」/「文明简介」/ 全文 自动名词超链接 + 科技浮窗
 * ---------------------------------------------------------------------
 * 用法：在页面 $Tail 区域（其它 js 之后）加一行即可，无需改任何 HTML/CSS：
 *   <script language="javascript" src="https://seicing.com/js/aoe4termlink.js"></script>
 *
 * 功能：
 *   1) 名词 → 页面链接（数据来自同目录 aoe4_names.json）
 *   2) 科技名 → 悬停浮窗（数据来自 tech.js 里的 ayanami，调用现成的
 *      showPic()/hiddenPic()，生成的写法与页面里已有的科技 <a> 完全一致）
 *   3) 从文明页点进单位/建筑时，自动带上本页的 ?civ=xxx
 *   4) 处理范围可切换：只处理「更新日志 + 文明简介」，或整篇文章正文
 *   5) 更新日志里的「数字+资源」（如 200肉）转成「资源图标 + 数字」，带独立开关，
 *      并支持复制时还原为原文（见 CONFIG.resourceIcon* 相关配置）
 *
 * 处理范围：
 *   restrictToSections = true  → 只处理 sectionAnchors 里列出的区块（默认）：
 *        change = 更新日志（单位 / 建筑 / 文明）
 *        jia    = 简介（单位 / 建筑 / 文明）
 *        sp     = 加成（单位 / 建筑）/ 特性（文明）
 *        sp1    = 科技（建筑 / 地标；单位页一般没有这一节）
 *   restrictToSections = false → 整篇文章正文（.entry，含历史/杂项/科技树等）
 *   临时预览：在 URL 后面加 ?termlink=all 或 ?termlink=section 即可覆盖上面的设置
 *
 * 数据来源：
 *   - aoe4_names.json：name["zh-hans"] + link；另外把 link 的“页面名”
 *     （如 英格兰、贞德的骑兵）也当别名，因为正文常用页面名而不是全称
 *   - tech.js 的 ayanami 键名：科技/加成/部分单位建筑的浮窗文案
 *
 * 已知冲突规避：
 *   - 不进入已有的 <a>、标题(h1~h6)、script/style/code/pre 等节点；
 *     已经用 <a onmousemove="showPic(...)"> 包好的科技不会被二次包裹
 *   - 不使用 jQuery，不与 tech.js / defaultall.js / aoe4button.js / sound.js 抢全局变量
 *   - 只替换文本节点，不重建 DOM 结构，不改样式
 *   - 名词链接用站点已有的 .special-link；科技浮窗链接属性与现有写法一致
 * ===================================================================== */
(function () {
    'use strict';

    /* 重复引入保护（同一页面只装一次） */
    if (window.AOE4TermLink && window.AOE4TermLink.__installed) return;

    /* ================================================================
     * 可调配置
     * ================================================================ */
    var CONFIG = {
        /* ---------- 处理范围 ---------- */
        // 是否限制在下面列出的区块内
        //   true  = 只处理 sectionAnchors 里的区块（默认）
        //   false = 处理整篇文章正文（.entry）
        restrictToSections: true,
        // 需要处理的区块，按页面上 <a id="..."> 的 id 指定（存在哪节就处理哪节）：
        //   change = 更新日志（单位 / 建筑 / 文明）
        //   jia    = 简介（单位 / 建筑 / 文明）
        //   sp     = 加成（单位 / 建筑）/ 特性（文明）
        //   sp1    = 科技（建筑 / 地标；单位页一般没有这一节）
        sectionAnchors: ['change', 'jia', 'sp', 'sp1', 'voi'],
        // 某些区块里不做任何链接的标签（按区块锚点 id，值是标签名数组）：
        //   sp（特性 / 加成）里的 <b> 是加成名称，保持纯文本
        //   写法示例：{ 'sp': ['B'], 'jia': ['B', 'I'] }
        sectionSkipTags: {
            'sp': ['B'],
            'voi': ['B']
        },
        // 全文模式下取正文的容器（按顺序取第一个存在的）
        fullScopeSelectors: ['.entry', '#content'],
        // 整个子树都不处理的容器（CSS 选择器）：
        //   #naruto 是「建筑群」的图片墙，下面的文字只是缩略图说明，不适合做链接
        excludeSelectors: ['#naruto'],
        // 可用 URL 参数临时覆盖范围：?termlink=all / ?termlink=section
        scopeQueryParam: 'termlink',
        // 脚本只在这三类页面生效（防止以后误挂到别的页面）；设为 null 表示不限制
        pagePattern: /\/aoe2\/(buildingsaoe4|unitaoe4|4)\//,
        civPagePattern: /\/aoe2\/4\/[^\/\?#]+$/,

        /* ---------- 名词链接 ---------- */
        linkClass: 'special-link',
        // 词条最小长度：单字名词（如 json 里的「汗」）会命中「可汗」「汗国」，默认排除
        minWordLength: 2,
        // 额外不想变成链接的词，例如 ['草原', '市场']
        // 支持多字短语：整段保持纯文本，内部也不会再被拆开
        //   （例如屏蔽「十字与玫瑰骑士」后，里面的「骑士」也不会被点亮）
        blockedWords: ['十字与玫瑰骑士', '骑士团', '城堡时代', '城堡/', '城堡 /', '攻城战象', '骑兵的战马', '点燃的炸药', '使用炸药攻击', '变成私有的农场和牧场', '可汗', '汗国', '派遣', '部署骑手的速度', '加冕萨克森国王', '亨利·格罗斯蒙特', '智者雅罗斯拉夫一世', '奥斯曼一世',],
        // 不给自己链自己（例如「长矛兵」页面更新日志里的「长矛兵」）
        skipSelfLink: false,

        /* ---------- 科技浮窗 ---------- */
        // 是否把正文里单独出现的科技名做成 <a onmousemove="showPic(...)">
        enableTechTooltip: true,
        // 科技名最小长度（ayanami 里有单字「牛」，会误伤「牛肉」等）
        techMinWordLength: 2,
        // 不想做浮窗的科技名，例如 ['攻城武器', '防御工事']
        techBlockedWords: [],
        // 正文里的「强化版」写法：基础科技名 + 括号后缀，例如 特制矿锄(已强化)
        // 数据集里这类词写成 特制矿锄已强化，这里自动把括号部分吃进同一个链接：
        //   存在「X已强化」这个键 → 浮窗用进阶版；不存在（已删除的科技）→ 退回基础科技 X
        techSuffixDisplay: ['已强化', '已升级'],
        // 同一个词在不同页面含义不同时的例外：
        //   键 = 页面文件名（不含 .html），值 = { 词: 'tech' | 'link' | '' | '另一个词' }
        //   'tech'            = 走科技浮窗（showPic）
        //   'link'            = 走词条页面链接
        //   ''/'block'/'none' = 本页不处理这个词（其它页面不受影响）
        //   '另一个词'         = 本页把这个词当作另一个词处理（换链）
        // 例：大名府邸 在「日本」页是科技，在「战国大名」页是建筑；
        //     「日本」页里的「大名」指历史上的大名，不链到单位页
        wordOverrides: {
            '神圣罗马帝国': { '鼓舞': '高级教士激励', },
            '龙之骑士团': { '鼓舞': '高级教士激励', },
            '日本': { '城堡': '日本城堡', '大名府邸': 'tech', '大名': '' },
            '中国': { '防御工事': '', },
            '朱子遗训': { '防御工事': '', },
            // 德里苏丹国的单字科技「派」在数据集里叫 派sul
            '德里苏丹国': { '防御工事': '', '狂热': '狂热sul', '派': '派sul' },
            '图格鲁克王朝': { '防御工事': '', },
            '学者': { '狂热': '狂热sul' },
            '步弓手': { '派': '派sul' },
            '弩手': { '派': '派sul' },
            // 蒙古的单字单位「汗」：值可以直接写页面路径
            '蒙古': { '汗': 'unitaoe4/汗' },
            '汗': { '汗': 'unitaoe4/汗' },
            '战国大名': { '城堡': '日本城堡', '大名府邸': 'link' }
        },
        // 词库里没有、但站点上确实存在的页面：手动补成词条
        //   值填 aoe2 下的页面路径（如 buildingsaoe4/日本城堡），也可以直接写完整链接
        extraLinks: {
            '日本城堡': 'buildingsaoe4/日本城堡'
        },
        // 别名组：把一组写法归并到同一个目标词（目标词必须已经存在）
        //   写法：'目标词': ['别名1', '别名2', ...]
        //   正文里出现别名时，整个别名都会变成链接/浮窗，指向目标词。
        //   例：武田大名府邸 / 织田大名府邸 / 北条大名府邸 都当作「大名府邸」
        //       旗本武士 / 旗本日本武士 都当作「刀剑旗本武士」
        aliases: {
            '大名府邸': ['武田大名府邸', '织田大名府邸', '北条大名府邸'],
            '配重式巨型投石机': ['巨型投石机'],
            '渔船': ['捕鱼艇'],
            '贾洛尔恩人': ['恩人系列科技'],
            '商船': ['贸易船'],
            '医疗大象': ['治疗者大象'],
            '贞德的骑兵': ['贞德的精锐骑兵'],
            '刀剑旗本武士': ['旗本武士', '旗本日本武士']
        },
        // 数据集里「文化偏殿发展」没有分隔符，网页写成「文化偏殿 : 发展」「军事偏殿-援军」
        // 每项：[前缀, 后缀, 目标键]（省略目标键时 = 前缀+后缀，即数据集的键）
        // 会按下面的分隔符表自动生成各种写法
        techSplitAliases: [
            ['文化偏殿', '发展'],
            ['文化偏殿', '后勤学'],
            ['经济偏殿', '发展'],
            ['经济偏殿', '工业'],
            ['军事偏殿', '铁匠大师'],
            ['军事偏殿', '援军'],
            ['商业偏殿', '顾问'],
            ['商业偏殿', '集市'],
            // 网页里有时把「商业偏殿」写成「贸易偏殿」，有时把「集市」写成「市集」
            ['贸易偏殿', '顾问', '商业偏殿顾问'],
            ['贸易偏殿', '集市', '商业偏殿集市'],
            ['贸易偏殿', '市集', '商业偏殿集市']
        ],
        // 生成上面这些写法时使用的分隔符
        splitSeparators: [' : ', '： ', ' :', '：', ':', ' : ', ' - ', '-', '—', '－'],

        /* ---------- civ 参数 ---------- */
        // 给单位/建筑目标补上当前页面的 ?civ=
        keepCivParam: true,
        // 文明页面：从页面自身的站内链接统计出本页文明代码（朱子遗训 → zxl）
        detectCivFromLinks: true,
        // 目标页没有当前文明变体时（例如 蒙古 页链到 农田?civ=mon），
        // 自动退回该页第一个文明按钮，避免按钮放大 / 内容不切换
        fixUnsupportedCiv: true,

        /* ---------- 资源图标（独立功能，仅处理「更新日志」） ---------- */
        // 总开关：true = 把更新日志里的「数字+资源」（如 200肉）换成「图标 + 数字」；
        // false = 完全不动，随时改这里就能关闭
        enableResourceIcons: true,
        // 图标名 -> 行文里可能出现的词
        // 写法：'图标名': ['行文词1', '行文词2', ...]
        resourceIconMap: {
            '肉': ['肉', '食物'],
            '木': ['木', '木头', '木材'],
            '金': ['金', '黄金'],
            '银': ['银', '白银'],
            '油': ['油', '橄榄油'],
            '石': ['石', '石头', '石材', '石料'],
            '时间': ['时间', '秒',],
        },
        // 图标宽度（px）：没列出的用默认 20px；时间图标偏大，用 16px
        resourceIconWidths: {
            '时间': 16
        },
        resourceIconDefaultWidth: 20,
        // 这些图标如果后面紧跟数字（例：每5秒4点生命值 里的「5秒」），就不做转换
        // 只对列出的图标生效
        resourceIconSkipIfNextDigit: ['时间'],
        // 图标目录前缀
        resourceIconPath: 'https://data.seicing.com/seicingdepot/3fatcatpool/aoe4/tech/',
        // 复制还原：复制更新日志时，把「图标 + 数字」还原成原来的「数字 + 资源」文字
        resourceCopyRestore: true,

        /* ---------- 其它 ---------- */
        jsonFile: 'aoe4_names.json',
        debug: true
    };

    /* ================================================================
     * 一、加载词库 json
     * ================================================================ */
    var scriptSrc = document.currentScript ? document.currentScript.src : '';

    function buildDataUrls() {
        var urls = [];
        // 1) 与本 js 同目录 —— 最可靠（构建后是 https://seicing.com/js/xxx.json）
        if (scriptSrc) urls.push(scriptSrc.replace(/[^\/]*$/, CONFIG.jsonFile));
        // 2) 构建前的 $ 占位写法
        urls.push('https://seicing.com/js/' + CONFIG.jsonFile);
        // 3) 站点根目录
        urls.push('/js/' + CONFIG.jsonFile);

        var out = [];
        for (var i = 0; i < urls.length; i++) {
            if (out.indexOf(urls[i]) < 0) out.push(urls[i]);
        }
        return out;
    }

    function loadJSON(urls, i, onDone, onFail) {
        if (i >= urls.length) { onFail(); return; }
        var xhr = new XMLHttpRequest();
        try {
            xhr.open('GET', urls[i], true);
        } catch (err) {
            loadJSON(urls, i + 1, onDone, onFail);
            return;
        }
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            var ok = (xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText);
            if (!ok) { loadJSON(urls, i + 1, onDone, onFail); return; }
            var data;
            try {
                data = JSON.parse(xhr.responseText);
            } catch (err) {
                loadJSON(urls, i + 1, onDone, onFail);
                return;
            }
            onDone(data);
        };
        try {
            xhr.send(null);
        } catch (err) {
            loadJSON(urls, i + 1, onDone, onFail);
        }
    }

    /* ================================================================
     * 二、建词库与正则
     * ================================================================ */

    // 取 link 的最后一段（页面名），例如 "https://seicing.com/html/aoe2/4/英格兰" -> "英格兰"
    function linkBasename(link) {
        var path = String(link).split('#')[0].split('?')[0].replace(/\/+$/, '');
        var name = path.substring(path.lastIndexOf('/') + 1);
        try { name = decodeURIComponent(name); } catch (err) { /* 保持原样 */ }
        return name;
    }

    function escapeRegExp(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function toBlockedMap(list) {
        var map = Object.create(null);
        (list || []).forEach(function (w) { map[String(w).trim()] = true; });
        return map;
    }

    // 词 -> { href } 或 { tech }
    // 同时记下每个词的页面链接（nounLinks），供 wordOverrides 里强制 'link' 时使用
    var nounLinks = Object.create(null);

    function buildWordIndex(list) {
        var map = Object.create(null);
        var blocked = toBlockedMap(CONFIG.blockedWords);

        function add(word, link) {
            if (!word) return;
            word = String(word).trim();
            if (!word) return;
            if (word.length < CONFIG.minWordLength) return;
            if (blocked[word]) return;
            if (!(word in nounLinks)) nounLinks[word] = link;
            if (word in map) return;   // 先到先得：zh-hans 名称优先于页面名
            map[word] = { href: link };
        }

        list.forEach(function (item) {
            if (!item || !item.link) return;
            var names = item.name;
            if (names && typeof names === 'object') {
                add(names['zh-hans'] || names.zh || names['zh-cn'], item.link);
            } else if (typeof names === 'string') {
                add(names, item.link);
            }
            add(linkBasename(item.link), item.link);
        });

        return map;
    }

    // tech.js 里的 ayanami（顶层 let，其它脚本可直接按名字访问）
    var techDictCache = null;
    var techDictResolved = false;

    function readTechDict() {
        if (techDictResolved) return techDictCache;
        techDictResolved = true;
        techDictCache = null;

        if (!CONFIG.enableTechTooltip) return null;
        var dict = null;
        try {
            if (typeof ayanami !== 'undefined') dict = ayanami;
        } catch (err) {
            dict = null;
        }
        if (!dict || typeof dict !== 'object') return null;
        // showPic / hiddenPic 由 tech.js 提供，缺一个就不做浮窗
        if (typeof showPic !== 'function' || typeof hiddenPic !== 'function') return null;
        techDictCache = dict;
        return dict;
    }

    // extraLinks 的值：可以写 aoe2 下的相对路径，也可以写 $ 开头的完整链接
    // 注意：这里不要写出连续的占位符字符串（构建脚本会全局替换，写进正则会把代码改坏）
    function normalizeExtraLink(value) {
        var v = String(value || '').trim();
        if (!v) return '';
        var first = v.charAt(0);
        if (first === '$' || first === '/' || /^https?:/i.test(v)) return v;
        return 'https://seicing.com/html/aoe2/' + v.replace(/^\/+/, '');
    }

    // 判断一个配置值是不是“页面路径 / 完整链接”（而不是词名或关键字）
    function looksLikeLink(value) {
        var v = String(value || '');
        if (!v) return false;
        var first = v.charAt(0);
        return first === '/' || first === '$' || /^https?:/i.test(v) || v.indexOf('/') >= 0;
    }

    // 词库（aoe4_names.json）里没有、但页面上存在的词条，例如 日本城堡
    function addExtraLinks(map) {
        var table = CONFIG.extraLinks || {};
        var added = 0;

        for (var word in table) {
            if (!Object.prototype.hasOwnProperty.call(table, word)) continue;
            var w = String(word).trim();
            var href = normalizeExtraLink(table[word]);
            if (!w || !href) continue;
            if (w in map) continue;                 // 已有词条不覆盖
            map[w] = { href: href };
            if (!(w in nounLinks)) nounLinks[w] = href;
            added++;
        }
        return added;
    }

    // 把科技名并进词库：同名的页面词条优先（军事学校 / 大名府邸 / 重型火炮）
    function addTechWords(map) {
        var dict = readTechDict();
        if (!dict) return 0;

        var blocked = toBlockedMap(CONFIG.techBlockedWords);
        var count = 0;

        for (var key in dict) {
            if (!Object.prototype.hasOwnProperty.call(dict, key)) continue;
            var word = String(key).trim();
            if (!word) continue;
            if (word.length < CONFIG.techMinWordLength) continue;
            if (blocked[word]) continue;
            if (word in map) continue;
            map[word] = { tech: word };
            count++;
        }
        return count;
    }

    // 当前页面的文件名（不含 .html），用于 wordOverrides 查表
    function getPageName() {
        var path = window.location.pathname;
        var name = path.substring(path.lastIndexOf('/') + 1);
        try { name = decodeURIComponent(name); } catch (err) { /* 保持原样 */ }
        return name.replace(/\.html?$/i, '').trim();
    }

    // 页面级例外：把指定词强制成科技浮窗 / 页面链接，或在本页屏蔽掉
    function applyWordOverrides(map) {
        var table = CONFIG.wordOverrides || {};
        var overrides = table[getPageName()];
        if (!overrides) return 0;

        var dict = readTechDict();
        var applied = 0;

        for (var word in overrides) {
            if (!Object.prototype.hasOwnProperty.call(overrides, word)) continue;
            var mode = overrides[word];

            if (mode === 'tech') {
                if (dict && Object.prototype.hasOwnProperty.call(dict, word)) {
                    map[word] = { tech: word };
                    applied++;
                }
            } else if (mode === 'link') {
                var href = nounLinks[word];
                if (href) {
                    map[word] = { href: href };
                    applied++;
                }
            } else if (mode === 'block' || mode === 'none' || mode === null || mode === '') {
                // 本页不处理这个词（其它页面不受影响）
                if (word in map) {
                    delete map[word];
                    applied++;
                }
            } else if (typeof mode === 'string') {
                // 换链：本页把这个词当作另一个词处理（例：日本页 城堡 → 日本城堡）
                var target = map[mode];
                if (target) {
                    map[word] = target.tech
                        ? { tech: target.tech }
                        : { href: target.href };
                    applied++;
                } else if (looksLikeLink(mode)) {
                    // 直接写页面路径/完整链接：本页把这个词链到该页面
                    // （单字词也能用，例如 蒙古页 汗 → unitaoe4/汗）
                    map[word] = { href: normalizeExtraLink(mode) };
                    applied++;
                } else if (window.console) {
                    console.warn('[aoe4termlink] 页面例外「' + getPageName() + '」的「' + word +
                        '」指向的词不存在：' + mode);
                }
            }
        }
        return applied;
    }

    // 别名组：把一组写法归并到同一个目标词
    // 别名继承目标词在当前页面的类型（页面链接 / 科技浮窗），
    // 匹配时「最长优先」，所以「武田大名府邸」会整体命中，而不是只亮「大名府邸」
    function addAliases(map) {
        var table = CONFIG.aliases || {};
        var applied = 0;

        for (var canonical in table) {
            if (!Object.prototype.hasOwnProperty.call(table, canonical)) continue;

            var target = map[canonical];
            if (!target) {
                if (window.console) console.warn('[aoe4termlink] 别名组的目标词不存在：' + canonical);
                continue;
            }

            var list = table[canonical];
            if (!Array.isArray(list)) list = [list];

            for (var i = 0; i < list.length; i++) {
                var alias = String(list[i] || '').trim();
                if (!alias) continue;
                if (alias === canonical) continue;

                map[alias] = target.tech
                    ? { tech: target.tech, aliasOf: canonical }
                    : { href: target.href, aliasOf: canonical };
                applied++;
            }
        }
        return applied;
    }

    // 带分隔符的科技写法：数据集「文化偏殿发展」→ 网页「文化偏殿 : 发展」「军事偏殿-援军」
    // 按 techSplitAliases 里的 [前缀, 后缀, 目标键] 生成各种分隔符写法
    function addSplitAliases(map) {
        var pairs = CONFIG.techSplitAliases || [];
        var seps = CONFIG.splitSeparators || [' : '];
        var added = 0;

        for (var i = 0; i < pairs.length; i++) {
            var pair = pairs[i];
            if (!pair || pair.length < 2) continue;

            var prefix = String(pair[0] || '').trim();
            var suffix = String(pair[1] || '').trim();
            var targetKey = String(pair[2] || (prefix + suffix)).trim();
            if (!prefix || !suffix) continue;

            var target = map[targetKey];
            if (!target) {
                if (window.console) console.warn('[aoe4termlink] 分隔符别名指向的科技不存在：' + targetKey);
                continue;
            }

            for (var s = 0; s < seps.length; s++) {
                var word = prefix + seps[s] + suffix;
                if (word in map) continue;
                map[word] = target.tech
                    ? { tech: target.tech, aliasOf: targetKey }
                    : { href: target.href, aliasOf: targetKey };
                added++;
            }
        }
        return added;
    }

    // 屏蔽词：以「纯文本占位」的形式参与匹配
    // 这样短语内部不会被拆开（十字与玫瑰骑士 里的 骑士 不会单独点亮），
    // 同时不影响更长的合法词条（最长优先）
    function addBlockedPhrases(map) {
        var list = CONFIG.blockedWords || [];
        var added = 0;
        for (var i = 0; i < list.length; i++) {
            var word = String(list[i] || '').trim();
            if (!word) continue;
            map[word] = { plain: true };
            added++;
        }
        return added;
    }

    function buildMatcher(map) {
        var words = Object.keys(map).sort(function (a, b) {
            if (b.length !== a.length) return b.length - a.length;  // 最长优先
            return a < b ? -1 : (a > b ? 1 : 0);
        });
        if (!words.length) return null;
        return new RegExp(words.map(escapeRegExp).join('|'), 'g');
    }

    /* ================================================================
     * 三、区块定位与文本节点收集
     * ================================================================ */

    var SKIP_TAGS = {
        A: 1, SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1,
        H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, BUTTON: 1, SELECT: 1, OPTION: 1
    };

    // 页面结构固定为 <div><h1><a id="change"></a>…</h1> 正文 … </div>
    // 所以区块容器 = 标题 h1 的父元素；取不到时退回 a 的父元素。
    function findScope(anchorId) {
        var anchor = document.getElementById(anchorId);
        if (!anchor) return null;
        var heading = anchor.closest ? anchor.closest('h1') : null;
        var scope = heading ? heading.parentElement : anchor.parentElement;
        if (!scope || scope === document.body || scope === document.documentElement) return null;
        return scope;
    }

    function findFullScope() {
        for (var i = 0; i < CONFIG.fullScopeSelectors.length; i++) {
            var el = document.querySelector(CONFIG.fullScopeSelectors[i]);
            if (el) return el;
        }
        return null;
    }

    function getScopes() {
        var restrict = CONFIG.restrictToSections;

        // URL 临时覆盖：?termlink=all / ?termlink=section
        var mode = CONFIG.scopeQueryParam ? getQuery(CONFIG.scopeQueryParam) : null;
        if (mode === 'all' || mode === 'full') restrict = false;
        else if (mode === 'section' || mode === 'sections') restrict = true;

        var scopes = [];
        if (restrict) {
            var anchors = CONFIG.sectionAnchors || [];
            for (var i = 0; i < anchors.length; i++) {
                var scope = findScope(anchors[i]);
                if (scope && scopes.indexOf(scope) < 0) scopes.push(scope);
            }
        } else {
            var full = findFullScope();
            if (full) scopes.push(full);
        }
        return scopes;
    }

    // 把 excludeSelectors 合成一个选择器，并做一次缓存
    var excludeSelectorCache = null;
    function getExcludeSelector() {
        if (excludeSelectorCache === null) {
            var list = CONFIG.excludeSelectors || [];
            excludeSelectorCache = list.length ? list.join(',') : '';
        }
        return excludeSelectorCache;
    }

    function matchesAny(el, selector) {
        var fn = el.matches || el.msMatchesSelector || el.webkitMatchesSelector;
        if (!fn) return false;
        try {
            return fn.call(el, selector);
        } catch (err) {
            return false;
        }
    }

    // 区块内不处理的标签（例如 特性 里的 <b> 加成名称）
    // 按锚点预先收集成集合，全文模式下同样有效
    var excludedElements = null;

    function buildExcludedElements() {
        var table = CONFIG.sectionSkipTags || {};
        var set = new WeakSet();

        for (var anchor in table) {
            if (!Object.prototype.hasOwnProperty.call(table, anchor)) continue;
            var tags = table[anchor];
            if (!tags || !tags.length) continue;

            var scope = findScope(anchor);
            if (!scope) continue;

            var list = scope.querySelectorAll(tags.join(','));
            for (var i = 0; i < list.length; i++) set.add(list[i]);
        }
        return set;
    }

    function collectTextNodes(scope) {
        var nodes = [];
        var excludeSelector = getExcludeSelector();
        var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
            acceptNode: function (node) {
                if (!node.nodeValue || !/\S/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
                var el = node.parentElement;
                while (el && el !== scope) {
                    if (SKIP_TAGS[el.tagName]) return NodeFilter.FILTER_REJECT;
                    if (el.classList && el.classList.contains(CONFIG.linkClass)) return NodeFilter.FILTER_REJECT;
                    if (excludeSelector && matchesAny(el, excludeSelector)) return NodeFilter.FILTER_REJECT;
                    if (excludedElements && excludedElements.has(el)) return NodeFilter.FILTER_REJECT;
                    el = el.parentElement;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        }, false);

        var n;
        while ((n = walker.nextNode())) nodes.push(n);
        return nodes;
    }

    /* ================================================================
     * 四、civ 代码与链接生成
     * ================================================================ */

    // 取当前页面的查询参数
    function getQuery(name) {
        var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(window.location.search);
        if (!m) return null;
        try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (err) { return m[1]; }
    }

    var civCode = null;

    // 兜底：URL 里的 ?civ= 在本页没有对应的文明按钮时（例如 蒙古 页链到 农田?civ=mon，
    // 但农田没有蒙古变体），aoe4button.js 的 showCiv() 永远不会被调用，
    // 结果文明按钮拿不到 .civactbtn 样式（图标全部放大）、内容也不切换。
    // 这里检测到这种情况就退回本页第一个文明按钮。
    var civFixTries = 0;

    function fixUnsupportedCiv() {
        if (!CONFIG.fixUnsupportedCiv) return;

        var civ = getQuery('civ');
        if (!civ) return;

        (function attempt() {
            // 本页支持这个文明：交给 aoe4button.js 正常处理
            if (document.getElementById(civ + 'Button0')) return;

            var first = document.querySelector('[id$="Button0"]');
            if (!first) {
                // 按钮可能是后续脚本渲染的，最多等 2 秒
                if (civFixTries++ < 40) setTimeout(attempt, 50);
                return;
            }

            var prefix = first.id.substring(0, first.id.length - 'Button0'.length);
            if (window.console) {
                console.info('[aoe4termlink] 本页没有 civ=' + civ + '，已退回 ' + prefix);
            }
            if (typeof showCiv === 'function') {
                showCiv(prefix);
            } else if (typeof first.click === 'function') {
                first.click();
            }
        })();
    }

    // 文明页面的 URL 里通常没有 ?civ=，但页面内的站内链接全都带着本文明代码，
    // 统计出现次数最多的那个即可（例：朱子遗训 → zxl）。
    function detectCivFromLinks() {
        var root = document.querySelector('.entry') || document;
        var links = root.querySelectorAll('a[href*="civ="]');
        var counts = Object.create(null);
        var best = null;
        var bestN = 0;
        for (var i = 0; i < links.length; i++) {
            var href = links[i].getAttribute('href') || '';
            var m = /[?&]civ=([a-z]{3})\b/.exec(href);
            if (!m) continue;
            var code = m[1];
            var n = (counts[code] || 0) + 1;
            counts[code] = n;
            if (n > bestN) { bestN = n; best = code; }
        }
        return best;
    }

    function resolveCivCode() {
        var fromUrl = getQuery('civ');
        if (CONFIG.detectCivFromLinks && CONFIG.civPagePattern.test(window.location.pathname)) {
            var detected = detectCivFromLinks();
            if (detected) return detected;
        }
        return fromUrl;
    }

    function withCivParam(link) {
        if (!CONFIG.keepCivParam || !civCode) return link;
        // 只给单位/建筑页带上 civ；文明页带 civ 没有意义（还可能触发 aoe4button.js 的轮询）
        if (!/\/(unitaoe4|buildingsaoe4)\//.test(link)) return link;
        if (/[?&]civ=/.test(link)) return link;
        return link + (link.indexOf('?') >= 0 ? '&' : '?') + 'civ=' + encodeURIComponent(civCode);
    }

    function normalizePath(path) {
        var p = String(path);
        try { p = decodeURIComponent(p); } catch (err) { /* 保持原样 */ }
        p = p.replace(/\/+$/, '').replace(/\.html?$/i, '').replace(/\/index$/i, '');
        return p.toLowerCase();
    }

    // 目标是否就是当前页面（用临时 a 元素解析，兼容相对/绝对链接）
    function isSelfLink(link) {
        if (!CONFIG.skipSelfLink) return false;
        var a = document.createElement('a');
        a.href = link;
        if (a.host !== window.location.host) return false;
        return normalizePath(a.pathname) === normalizePath(window.location.pathname);
    }

    // 科技浮窗链接：与页面里现成的写法保持一致
    //   <a onmousemove="showPic(event,'施肥');" onmouseout="hiddenPic();" class="special-link">施肥</a>
    // text = 显示出来的字（可能是别名）；key = 查 ayanami 用的键（目标词）
    function createTechLink(text, key) {
        var arg = String(key || text).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        var a = document.createElement('a');
        a.className = CONFIG.linkClass;
        a.setAttribute('onmousemove', "showPic(event,'" + arg + "');");
        a.setAttribute('onmouseout', 'hiddenPic();');
        a.textContent = text;
        return a;
    }

    // 「特制矿锄(已强化)」这种写法：基础科技名后面跟着括号后缀
    // 返回 { text: 要一并吃掉的字符串, key: 浮窗键 }，不是这种写法就返回 null
    var suffixRules = null;

    function getSuffixRules() {
        if (suffixRules) return suffixRules;
        suffixRules = [];
        var list = CONFIG.techSuffixDisplay || [];
        for (var i = 0; i < list.length; i++) {
            var suffix = String(list[i] || '').trim();
            if (!suffix) continue;
            suffixRules.push({
                suffix: suffix,
                re: new RegExp('^\\s*[(（]\\s*' + escapeRegExp(suffix) + '\\s*[)）]')
            });
        }
        return suffixRules;
    }

    function readSuffixDisplay(text, pos, baseKey) {
        var rules = getSuffixRules();
        if (!rules.length) return null;

        var rest = text.slice(pos);
        var dict = readTechDict();

        for (var i = 0; i < rules.length; i++) {
            var m = rules[i].re.exec(rest);
            if (!m) continue;
            var improved = baseKey + rules[i].suffix;
            var key = (dict && Object.prototype.hasOwnProperty.call(dict, improved)) ? improved : baseKey;
            return { text: m[0], key: key };
        }
        return null;
    }

    var wordIndex = null;
    var matcher = null;
    var techCount = 0;

    function linkifyTextNode(node) {
        var raw = node.nodeValue;
        // 源码是手工换行的，像「商业偏殿 :\n        集市」这种会被换行/缩进打断；
        // 这里按 HTML 的空白折叠规则合并成一个空格（渲染效果不变），否则带空格的别名匹配不上
        var text = raw.replace(/[ \t\r\n\f\v]+/g, ' ');
        if (text !== raw) node.nodeValue = text;
        matcher.lastIndex = 0;

        var match;
        var last = 0;
        var added = 0;
        var frag = null;

        while ((match = matcher.exec(text)) !== null) {
            var word = match[0];
            var entry = wordIndex[word];
            if (!entry) continue;

            if (frag === null) frag = document.createDocumentFragment();

            if (match.index > last) {
                frag.appendChild(document.createTextNode(text.slice(last, match.index)));
            }

            if (entry.plain) {
                // 屏蔽词：整段保持纯文本（内部不会再被拆出链接）
                frag.appendChild(document.createTextNode(word));
            } else if (entry.tech) {
                // 科技：悬停浮窗（别名时文字用别名，查表用目标词）
                var linkText = word;
                var techKey = entry.tech;
                // 强化版写法：特制矿锄(已强化) —— 括号后缀一起吃掉
                var suffix = readSuffixDisplay(text, matcher.lastIndex, techKey);
                if (suffix) {
                    linkText = word + suffix.text;
                    techKey = suffix.key;
                    matcher.lastIndex += suffix.text.length;
                }
                frag.appendChild(createTechLink(linkText, techKey));
                techCount++;
                added++;
            } else if (isSelfLink(entry.href)) {
                // 自己链自己没意义，保留纯文本（不计入链接数）
                frag.appendChild(document.createTextNode(word));
            } else {
                var a = document.createElement('a');
                a.className = CONFIG.linkClass;
                a.setAttribute('href', withCivParam(entry.href));
                a.textContent = word;
                frag.appendChild(a);
                added++;
            }
            last = matcher.lastIndex;
        }

        if (frag === null) return 0;
        if (last < text.length) {
            frag.appendChild(document.createTextNode(text.slice(last)));
        }
        node.parentNode.replaceChild(frag, node);
        return added;
    }

    function linkifyScope(scope) {
        if (!scope) return 0;
        // 已处理过就跳过（重复执行、或以后动态插入时不会重复包 <a>）
        if (scope.getAttribute('data-aoe4termlink') === '1') return 0;
        scope.setAttribute('data-aoe4termlink', '1');

        var nodes = collectTextNodes(scope);
        var added = 0;
        for (var i = 0; i < nodes.length; i++) {
            added += linkifyTextNode(nodes[i]);
        }
        return added;
    }

    /* ================================================================
     * 资源图标（独立功能）：只处理「更新日志」（#change）
     * ================================================================ */

    // 只跳过这些标签，避免误改已有链接/脚本
    var RES_SKIP_TAGS = {
        A: 1, SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1
    };
    var resourceCopyBound = false;

    // 把配置展开成「行文词 -> 图标名」（兼容旧的“行文词 -> 图标名”写法）
    var resourceWordIconCache = null;

    function getResourceWordIconMap() {
        if (resourceWordIconCache) return resourceWordIconCache;

        var source = CONFIG.resourceIconMap || {};
        var out = Object.create(null);

        for (var key in source) {
            if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
            var value = source[key];
            if (Array.isArray(value)) {
                // 新写法：'肉': ['肉', '食物']
                for (var i = 0; i < value.length; i++) {
                    var word = String(value[i] || '').trim();
                    if (word && !(word in out)) out[word] = key;
                }
            } else if (typeof value === 'string') {
                // 旧写法：'食物': '肉'
                out[key] = value;
            }
        }

        resourceWordIconCache = out;
        return out;
    }

    function buildResourceRegex() {
        var map = getResourceWordIconMap();
        var words = Object.keys(map).sort(function (a, b) {
            return b.length - a.length;
        });
        if (!words.length) return null;
        return new RegExp('(\\d+(?:\\.\\d+)?)\\s*(' +
            words.map(escapeRegExp).join('|') + ')', 'g');
    }

    function makeResourceIcon(word, num, orig) {
        var wordToIcon = getResourceWordIconMap();
        var iconName = wordToIcon[word];
        var widths = CONFIG.resourceIconWidths || {};
        var width = Object.prototype.hasOwnProperty.call(widths, iconName)
            ? widths[iconName]
            : CONFIG.resourceIconDefaultWidth;
        var widthText = String(width);
        if (!/px$/i.test(widthText)) widthText += 'px';

        var img = document.createElement('img');
        img.setAttribute('src', CONFIG.resourceIconPath + iconName + '.png');
        img.setAttribute('width', widthText);
        // 复制还原用：记录图标前的原始文字（含数字）
        img.setAttribute('data-aoe4res', word);
        img.setAttribute('data-aoe4num', num);
        img.setAttribute('data-aoe4orig', orig);
        return img;
    }

    // 单段文本节点：「150肉250金」-> [icon肉]150[icon金]250
    function convertResourceTextNode(node, regex) {
        var text = node.nodeValue;
        if (!text) return 0;

        var wordToIcon = getResourceWordIconMap();
        var skipNextDigitIcons = CONFIG.resourceIconSkipIfNextDigit || [];

        regex.lastIndex = 0;
        var match;
        var last = 0;
        var frag = null;
        var count = 0;

        while ((match = regex.exec(text)) !== null) {
            if (match[0].length === 0) {
                regex.lastIndex++;
                continue;
            }

            var num = match[1];
            var word = match[2];
            var iconName = wordToIcon[word];

            // 例：每5秒4点生命值 —— 「秒」后面紧跟数字时，这个「5秒」不转时间图标
            if (skipNextDigitIcons.indexOf(iconName) >= 0 &&
                /^\s*\d/.test(text.slice(regex.lastIndex))) {
                continue;
            }

            if (frag === null) frag = document.createDocumentFragment();
            if (match.index > last) {
                frag.appendChild(document.createTextNode(text.slice(last, match.index)));
            }
            frag.appendChild(makeResourceIcon(word, num, match[0]));
            frag.appendChild(document.createTextNode(num));
            last = regex.lastIndex;
            count++;
        }

        if (frag === null) return 0;
        if (last < text.length) {
            frag.appendChild(document.createTextNode(text.slice(last)));
        }
        node.parentNode.replaceChild(frag, node);
        return count;
    }

    function applyResourceIcons() {
        if (!CONFIG.enableResourceIcons) return 0;

        // 不受 sectionAnchors / restrictToSections / ?termlink 影响，只认更新日志
        var scope = findScope('change');
        if (!scope) return 0;
        if (scope.getAttribute('data-aoe4resicons') === '1') return 0;

        var regex = buildResourceRegex();
        if (!regex) return 0;
        scope.setAttribute('data-aoe4resicons', '1');

        var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
            acceptNode: function (node) {
                if (!node.nodeValue || !/\S/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
                var el = node.parentElement;
                while (el && el !== scope) {
                    if (RES_SKIP_TAGS[el.tagName]) return NodeFilter.FILTER_REJECT;
                    el = el.parentElement;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        }, false);

        var nodes = [];
        var n;
        while ((n = walker.nextNode())) nodes.push(n);

        var total = 0;
        for (var i = 0; i < nodes.length; i++) {
            total += convertResourceTextNode(nodes[i], regex);
        }
        if (CONFIG.debug && window.console) {
            console.info('[aoe4termlink] 资源图标：' + total + ' 处');
        }
        return total;
    }

    // 复制还原：选中内容里如果包含「[icon]数字」，把图标替换回原来的「数字+资源」文字，
    // 这样复制出来的纯文本和转换前一致（只处理包含转换结果的选择）。
    function restoreResourceCopy(sel) {
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
        var frag;
        try {
            frag = sel.getRangeAt(0).cloneContents();
        } catch (err) {
            return null;
        }
        var imgs = frag.querySelectorAll ? frag.querySelectorAll('img[data-aoe4res]') : [];
        if (!imgs.length) return null;

        for (var i = 0; i < imgs.length; i++) {
            var img = imgs[i];
            var orig = img.getAttribute('data-aoe4orig') || '';
            var num = img.getAttribute('data-aoe4num') || '';
            var next = img.nextSibling;
            if (next && next.nodeType === 3 && num && next.nodeValue.indexOf(num) === 0) {
                // 图标在前、数字在后：把数字改成「数字+资源」，再删掉图标
                next.nodeValue = orig + next.nodeValue.slice(num.length);
                img.parentNode.removeChild(img);
            } else {
                img.parentNode.replaceChild(document.createTextNode(orig), img);
            }
        }

        var plain = frag.textContent;
        var holder = document.createElement('div');
        holder.appendChild(frag);
        return { plain: plain, html: holder.innerHTML };
    }

    function installResourceCopyRestore() {
        if (resourceCopyBound) return;
        resourceCopyBound = true;
        document.addEventListener('copy', function (e) {
            if (!CONFIG.enableResourceIcons || !CONFIG.resourceCopyRestore) return;
            if (!e.clipboardData) return;

            var sel = window.getSelection ? window.getSelection() : null;
            var restored = restoreResourceCopy(sel);
            if (!restored) return;

            try {
                e.clipboardData.setData('text/plain', restored.plain);
                e.clipboardData.setData('text/html', restored.html);
                e.preventDefault();
            } catch (err) {
                // 设置失败就让浏览器走默认复制
            }
        }, false);
    }

    // 与词库加载无关，DOM 就绪就执行，只认更新日志
    function initResourceIcons() {
        if (!CONFIG.enableResourceIcons) return;
        applyResourceIcons();
        installResourceCopyRestore();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initResourceIcons);
    } else {
        initResourceIcons();
    }

    /* ================================================================
     * 五、主流程
     * ================================================================ */

    function run() {
        if (!matcher) return;

        var path = window.location.pathname;
        if (CONFIG.pagePattern && !CONFIG.pagePattern.test(path)) return;

        civCode = resolveCivCode();
        excludedElements = buildExcludedElements();

        var scopes = getScopes();
        var total = 0;
        techCount = 0;
        for (var i = 0; i < scopes.length; i++) {
            total += linkifyScope(scopes[i]);
        }

        if (CONFIG.debug && window.console) {
            var mode = (scopes.length && scopes[0] === findFullScope()) ? '全文' : '限定区块';
            console.info('[aoe4termlink] ' + mode + '：' + scopes.length + ' 个区块，共 ' + total +
                ' 处（其中科技浮窗 ' + techCount + ' 处），civ=' + (civCode || '无'));
        }
    }

    var installed = false;

    function start() {
        if (installed) return;
        installed = true;
        // 先修文明按钮状态（不依赖词库是否加载成功）
        fixUnsupportedCiv();
        loadJSON(buildDataUrls(), 0, function (list) {
            if (!list || !list.length) return;
            wordIndex = buildWordIndex(list);
            addExtraLinks(wordIndex);
            addTechWords(wordIndex);
            applyWordOverrides(wordIndex);
            addAliases(wordIndex);
            addSplitAliases(wordIndex);
            addBlockedPhrases(wordIndex);
            matcher = buildMatcher(wordIndex);
            run();
        }, function () {
            if (window.console) console.warn('[aoe4termlink] 无法加载 ' + CONFIG.jsonFile + '，已跳过自动链接');
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    /* 暴露一个手动执行入口：处理后来才插入页面的区块（已处理的不会重复处理） */
    window.AOE4TermLink = {
        __installed: true,
        config: CONFIG,
        apply: run,
        applyResourceIcons: applyResourceIcons
    };
})();
