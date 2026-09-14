import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const VERSION = JSON.parse(await readFile(path.join(SITE_ROOT, 'package.json'), 'utf8')).version;
const SCHEMA_VERSION = 4;

const DYNASTY_SCOPES = {
  xia: {
    officialRange: { start: -2070, end: -1600 },
    periods: [
      ['xia-prehistory', '传统叙事中的建国前史', -2080, -2071, 'prelude'],
      ['xia-traditional-foundation', '传统叙事中的建立与失国', -2070, -1900, 'official'],
      ['xia-late-traditional', '少康复国至夏商更替', -1899, -1600, 'official']
    ]
  },
  shang: {
    officialRange: { start: -1600, end: -1046 },
    periods: [
      ['shang-prehistory', '商族兴起与灭夏前史', -1620, -1601, 'prelude'],
      ['shang-early', '早商与多次迁都', -1600, -1301, 'official'],
      ['shang-yin', '殷墟晚商', -1300, -1046, 'official']
    ]
  },
  zhou: {
    officialRange: { start: -1046, end: -256 },
    periods: [
      ['zhou-prehistory', '周人克商前史', -1050, -1047, 'prelude'],
      ['zhou-western', '西周', -1046, -771, 'official'],
      ['zhou-spring-autumn', '东周·春秋', -770, -476, 'official'],
      ['zhou-warring-states', '东周·战国', -475, -256, 'official']
    ]
  },
  qin: {
    officialRange: { start: -221, end: -206 },
    periods: [
      ['qin-unification-prelude', '秦国统一战争前史', -250, -222, 'prelude'],
      ['qin-unification', '秦帝国建立与制度推行', -221, -210, 'official'],
      ['qin-collapse', '秦末危机与亡国', -209, -206, 'official']
    ]
  },
  han: {
    officialRange: { start: -206, end: 220 }
  },
  'three-kingdoms': {
    officialRange: { start: 220, end: 280 },
    periods: [
      ['three-kingdoms-foundation', '三国建立', 220, 229, 'official'],
      ['three-kingdoms-power-shift', '三国对峙与权力转移', 230, 263, 'official'],
      ['three-kingdoms-ending', '蜀亡、魏晋易代与吴亡', 264, 280, 'official']
    ]
  },
  'jin-sixteen-kingdoms': { officialRange: { start: 265, end: 439 } },
  'southern-northern-dynasties': { officialRange: { start: 420, end: 589 } },
  sui: { officialRange: { start: 581, end: 618 } },
  tang: {
    officialRange: { start: 618, end: 907 },
    periods: [
      ['tang-founding', '唐朝建立与贞观前期', 618, 626, 'official'],
      ['tang-zhenguan-expansion', '贞观后期与高宗前期', 627, 649, 'official'],
      ['tang-gaozong-wuzhou-expansion', '高宗、武周与中宗复位', 650, 705, 'official'],
      ['tang-kaiyuan-anshi', '开元至安史之乱', 706, 763, 'official'],
      ['tang-middle-late', '中晚唐', 764, 907, 'official'],
      ['tang-contemporary-continuation', '同期东北、西南政权延续', 908, 926, 'continuation']
    ]
  },
  'five-dynasties': {
    officialRange: { start: 907, end: 979 },
    periods: [
      ['five-dynasties-prehistory', '唐末诸镇建国前史', 902, 906, 'prelude'],
      ['five-later-liang', '后梁与诸国并立', 907, 922, 'official'],
      ['five-later-tang', '后唐扩张与重组', 923, 935, 'official'],
      ['five-later-jin', '后晋、契丹与南方政权', 936, 946, 'official'],
      ['five-later-han', '辽灭晋与后汉短局', 947, 950, 'official'],
      ['five-later-zhou', '后周改革与宋初鼎革', 951, 960, 'official'],
      ['five-kingdoms-end', '十国政权的次第收束', 961, 979, 'official']
    ]
  },
  liao: {
    officialRange: { start: 916, end: 1218 },
    periods: [
      ['liao-prehistory', '契丹建国前史', 901, 915, 'prelude'],
      ['liao-foundation', '辽朝建立与前期扩张', 916, 947, 'official'],
      ['liao-song-fall', '辽宋对峙与辽亡', 948, 1123, 'official'],
      ['western-liao-continuation', '西辽延续', 1124, 1218, 'official']
    ]
  },
  song: { officialRange: { start: 937, end: 1279 } },
  'western-xia': {
    officialRange: { start: 1038, end: 1227 },
    periods: [
      ['western-xia-prehistory', '党项政权建国前史', 1020, 1037, 'prelude'],
      ['western-xia-founding', '西夏建国与前期政局', 1038, 1081, 'official'],
      ['western-xia-late', '西夏中后期', 1082, 1227, 'official']
    ]
  },
  jin: {
    officialRange: { start: 1115, end: 1234 },
    periods: [
      ['jin-prehistory', '女真建国前史', 1113, 1114, 'prelude'],
      ['jin-rise', '金朝建立、扩张与灭辽北宋', 1115, 1127, 'official'],
      ['jin-standoff-fall', '宋金对峙与金亡', 1128, 1234, 'official']
    ]
  },
  yuan: {
    officialRange: { start: 1271, end: 1635 },
    periods: [
      ['yuan-prehistory', '大蒙古国与元朝建国前史', 1206, 1270, 'prelude'],
      ['yuan-kublai', '元朝建立与忽必烈时期', 1271, 1294, 'official'],
      ['yuan-middle', '元朝中期', 1295, 1322, 'official'],
      ['yuan-succession', '皇位频繁更替', 1323, 1332, 'official'],
      ['yuan-collapse', '元末与北元', 1333, 1635, 'official']
    ]
  },
  ming: { officialRange: { start: 1368, end: 1662 } },
  qing: {
    officialRange: { start: 1616, end: 1912 },
    periods: [
      ['qing-prehistory', '建州女真统一前史', 1583, 1615, 'prelude'],
      ['qing-conquest', '后金建立、清朝建国与入关', 1616, 1661, 'official'],
      ['qing-consolidation', '清朝统治巩固与鼎盛', 1662, 1799, 'official'],
      ['qing-crisis', '晚清危机与清朝终结', 1800, 1912, 'official']
    ]
  }
};

const PERIOD_RELATION_LABEL = {
  prelude: '建国前史',
  official: '',
  continuation: '同期政权延续'
};

const QIN_CORRECTIONS = {
  'zhou--250-qin-zhuangxiang-wang': {
    year: -250,
    date: '秦孝文王元年、庄襄王元年之际（约前250年）',
    title: '秦庄襄王继位并任吕不韦为相国',
    summary: '秦昭襄王去世后，孝文王服丧期满即位不久便去世，异人继位为庄襄王；庄襄王任吕不韦为相国，封文信侯，吕不韦进入秦国决策中枢。',
    chronology: [
      ['秦昭襄王五十六年', '昭襄王去世', '秦昭襄王去世，太子安国君继位为孝文王，并为先王服丧。'],
      ['秦孝文王元年', '孝文王短期在位', '孝文王正式即位三日后去世，子异人继承王位，是为庄襄王。'],
      ['庄襄王元年', '吕不韦入相', '庄襄王任吕不韦为相国，封文信侯，以河南洛阳十万户为食邑。']
    ],
    evidence: [
      ['《史记·秦本纪》', 'https://zh.wikisource.org/zh-hans/史記/卷005'],
      ['《资治通鉴·卷五》', 'https://zh.wikisource.org/zh-hans/資治通鑑/卷005']
    ]
  },
  'zhou--240-qin-zheng-ascends': {
    year: -247,
    date: '秦庄襄王三年（前247年）',
    title: '秦王政继位，吕不韦继续任相国',
    summary: '秦庄襄王去世，十三岁的嬴政继承秦王位；吕不韦继续担任相国并被尊称为仲父，秦国军政暂由相国和既有官僚体系主持。',
    chronology: [
      ['秦庄襄王三年五月', '庄襄王去世', '秦庄襄王在位三年后去世，王位由其子嬴政继承。'],
      ['前247年', '嬴政继位', '嬴政十三岁即秦王位，尚未亲政，沿用庄襄王时期的主要官员。'],
      ['即位初期', '吕不韦主持政务', '吕不韦仍任相国，受尊称为仲父，继续参与秦国中枢政务。']
    ],
    evidence: [
      ['《史记·秦始皇本纪》', 'https://zh.wikisource.org/zh-hans/史記/卷006'],
      ['《资治通鉴·卷六》', 'https://zh.wikisource.org/zh-hans/資治通鑑/卷006']
    ]
  },
  'zhou--230-lao-ai-rebellion': {
    year: -238,
    date: '秦王政九年（前238年）',
    title: '嫪毐盗用玺印发兵叛乱',
    summary: '秦王政在雍城举行冠礼期间，嫪毐盗用王玺和太后玺调发县卒、卫卒，企图进攻蕲年宫；秦王命昌平君、昌文君发兵迎击，嫪毐兵败被捕。',
    chronology: [
      ['秦王政九年四月', '秦王举行冠礼', '秦王政到雍城蕲年宫举行冠礼，嫪毐一党准备趁其离开咸阳发动兵变。'],
      ['前238年', '盗玺调兵', '嫪毐盗用秦王玺和太后玺，调动县卒、宫卫和属官，向蕲年宫方向发兵。'],
      ['交战后', '秦军平乱', '秦王命昌平君、昌文君攻击叛军，嫪毐败走后被捕，参加叛乱者按参与程度分别受罚。'],
      ['同年九月', '嫪毐被处死', '秦廷车裂嫪毐并灭其宗族，嫪毐门客也被流放或夺爵。']
    ],
    evidence: [
      ['《史记·秦始皇本纪》', 'https://zh.wikisource.org/zh-hans/史記/卷006'],
      ['《资治通鉴·卷六》', 'https://zh.wikisource.org/zh-hans/資治通鑑/卷006']
    ]
  },
  'zhou--220-lu-wei-exiled': {
    year: -235,
    date: '秦王政十二年（前235年）',
    title: '吕不韦被迫迁蜀后自杀',
    summary: '吕不韦因嫪毐案被免去相国职务并迁居河南；宾客和诸侯使者仍不断前往拜访，秦王随后命其举家迁往蜀地，吕不韦读诏后饮鸩自杀。',
    chronology: [
      ['秦王政十年', '免去相国', '嫪毐案处理后，秦王免去吕不韦相国职务，命其离开咸阳迁居河南封地。'],
      ['迁居期间', '宾客仍然往来', '吕不韦迁居河南后，诸侯宾客和使者仍持续前往拜访，秦王因此疑虑。'],
      ['秦王政十二年', '命迁蜀地', '秦王写信责问吕不韦与秦国的功劳和亲属关系，命他与家属迁往蜀地。'],
      ['接诏后', '饮鸩自杀', '吕不韦担心继续获罪，在迁徙前饮鸩自杀。']
    ],
    evidence: [
      ['《史记·吕不韦列传》', 'https://zh.wikisource.org/zh-hans/史記/卷085'],
      ['《资治通鉴·卷六》', 'https://zh.wikisource.org/zh-hans/資治通鑑/卷006']
    ]
  }
};

const HAN_EVENT_FIXES = {
  'three-kingdoms-0207-cao-cao-bei-fa': ['曹操北征乌桓', '207年，曹操出卢龙塞北征乌桓，行军经白檀、平冈而向柳城。八月，曹军在白狼山与蹋顿等部相遇，张辽为先锋击破乌桓军，蹋顿被斩，袁尚、袁熙逃往辽东。', [['出卢龙塞', '北征启程', '曹操率军出卢龙塞，开通沿途险阻，向柳城方向北进。'], ['白狼山', '两军相遇', '乌桓军与袁尚、袁熙会合，在白狼山与曹军相遇。'], ['八月', '张辽突击', '曹操见乌桓军阵势未整，命张辽率军突击。'], ['战后', '蹋顿战死', '蹋顿战死，乌桓军溃散，袁尚、袁熙逃往辽东。']]],
  'three-kingdoms-0213-cao-cao-shuai-shu': ['曹操进封魏公并建立魏国', '213年，汉献帝遣使册拜曹操为魏公，加九锡，置魏国，以邺为国都并设置官属。曹操三次辞让后受命，魏国成为汉廷名义下具有独立官署的封国。', [['册命', '进封魏公', '汉献帝遣御史大夫郗虑持节，册拜曹操为魏公。'], ['册命', '授予九锡', '册命授予曹操九锡，并准许以其封地建立魏国。'], ['建安十八年', '建都置官', '魏国以邺为国都，按照封国制度设置官属。'], ['三让后', '曹操受命', '曹操三次上表辞让，此后接受魏公和九锡之命。']]],
  'three-kingdoms-0197-cao-cao-zhang-xiu': ['曹操败张绣于宛城', '197年，曹操进攻宛城，张绣先降后反。张绣夜袭曹营，曹操军败退，曹昂、曹安民和典韦死于战事，曹操率余部撤出。', [['建安二年', '张绣请降', '曹操进军宛城，张绣率部请降。'], ['其后', '张绣反叛', '张绣转而反叛，率军突袭曹军营垒。'], ['交战时', '典韦守门', '典韦在营门拒战，掩护曹操撤离，随后战死。'], ['撤军时', '曹军败退', '曹昂、曹安民在战事中死亡，曹操率余部撤出宛城。']]],
  'three-kingdoms-0199-yuan-shao-gong-sun-zan': ['袁绍攻破易京，公孙瓒身亡', '199年，袁绍围攻公孙瓒据守的易京。公孙瓒谋求黑山军援助而未能出击，袁绍军以地道接近城台并纵火焚毁，公孙瓒杀死家属后自焚，易京失守。', [['易京', '袁绍围城', '袁绍军围攻易京，公孙瓒派人向黑山军求援。'], ['围城期间', '突围计划中止', '公孙瓒拟率骑兵突围，关靖劝其继续据守易京。'], ['建安四年', '地道攻台', '袁绍军挖掘地道并以木柱支撑，接近城台后纵火焚毁支柱。'], ['城破时', '公孙瓒身亡', '公孙瓒杀死家属后自焚，袁绍军登台攻取易京。']]],
  'three-kingdoms-0195-sun-ce-jiang-dong': ['孙策渡江攻取丹阳诸县', '195年，孙策率军渡江进攻刘繇，军至曲阿后击破其部。刘繇弃城离去，孙策又分兵攻击笮融、薛礼等部，取得丹阳一带若干城邑。', [['兴平二年', '孙策渡江', '孙策率军渡过长江，向刘繇控制的曲阿推进。'], ['曲阿', '击败刘繇军', '孙策军击败刘繇部队，刘繇放弃曲阿后撤。'], ['丹阳', '分兵继续进攻', '孙策分兵攻击笮融、薛礼等部，继续争夺丹阳郡县。'], ['同年', '接收部分城邑', '孙策军接收丹阳一带若干城邑，扩大在江东的控制范围。']]],
  'three-kingdoms-0200-sun-ce-yu-ci': ['孙策遇刺后孙权继统江东', '200年，孙策出猎时遇许贡旧客袭击，受伤后去世。临终前，孙策命张昭等辅佐孙权；孙权继统孙策部众，以讨虏将军领会稽太守，张昭、周瑜共同辅政。', [['建安五年', '孙策遇刺', '孙策单骑出行时遭许贡旧客袭击，身体受伤。'], ['伤重后', '安排继统', '孙策召见张昭等人，安排孙权继承并统率所属军政人员。'], ['同年', '孙策去世', '孙策伤势加重后去世。'], ['继统后', '张昭周瑜辅政', '孙权以讨虏将军领会稽太守，张昭、周瑜参与辅佐军政。']]],
  'three-kingdoms-0200-liu-bei-yuan-shao': ['刘备兵败后投奔袁绍', '200年，曹操东征刘备，刘备兵败后北奔袁绍。袁绍派将领出邺城迎接，刘备与袁绍在邺城以北会面，转入袁绍军中。', [['建安五年', '曹操东征', '曹操率军向徐州进攻刘备。'], ['徐州', '刘备兵败', '刘备军被曹操击败，离开徐州向北撤走。'], ['邺城以北', '袁绍出迎', '袁绍派将领出邺城迎接刘备，并亲自与其会面。'], ['会面后', '进入袁军', '刘备转入袁绍军中，继续参与对曹操的军事行动。']]],
  'three-kingdoms-0200-guan-yu-jiang-cao': ['关羽在下邳归附曹操', '200年，曹操东征刘备，刘备兵败离去，关羽留在下邳。曹军攻破下邳后获得关羽，关羽暂时归附曹操，刘备则北走袁绍。', [['建安五年', '曹操东征刘备', '曹操率军攻打刘备，刘备兵败后离开徐州。'], ['下邳', '关羽留守', '关羽留在下邳，刘备与其失去联系。'], ['城破后', '关羽归曹', '曹军攻破下邳并得到关羽，关羽暂时归附曹操。'], ['其后', '刘备北走', '刘备北上投奔袁绍，关羽暂留曹操军中。']]],
  'three-kingdoms-0200-guan-yu-ci-cao': ['关羽辞别曹操归附刘备', '200年，关羽得知刘备在袁绍军中后，封还曹操所赐物品，上书告辞，北赴袁军。曹操部下建议追赶，曹操以关羽各为其主为由不许追击。', [['建安五年', '得知刘备所在', '关羽获知刘备已经进入袁绍军中。'], ['辞行前', '封还赏赐', '关羽封存曹操所赐财物，并上书告辞。'], ['其后', '北赴袁军', '关羽离开曹营，向袁绍军所在方向寻找刘备。'], ['曹营', '曹操不许追击', '曹操部下请求追赶，曹操以各为其主为由加以制止。']]],
  'three-kingdoms-0201-liu-bei-liu-biao': ['刘备投奔刘表并驻屯新野', '201年，刘备再为曹操击败后南奔荆州。刘表亲至郊外迎接，以宾客之礼相待，增给兵员，使刘备驻屯新野。', [['建安六年', '刘备兵败', '曹操出兵攻击刘备，刘备再度失去立足地区。'], ['其后', '南走荆州', '刘备率余部南下，前往刘表控制的荆州。'], ['荆州', '刘表出迎', '刘表到郊外迎接刘备，按照宾客礼节接待。'], ['新野', '增兵驻屯', '刘表给刘备增加兵员，安排其驻屯新野。']]],
  'three-kingdoms-0207-san-gu-mao-lu': ['刘备访诸葛亮并请其出仕', '207年，刘备多次前往隆中拜访诸葛亮，诸葛亮出见。诸葛亮为刘备陈述取荆、益二州、结好孙权并抗衡曹操的部署，刘备邀请诸葛亮出仕。', [['隆中', '刘备多次拜访', '刘备前往隆中访诸葛亮，前两次没有相见。'], ['其后', '诸葛亮出见', '刘备再次来到隆中，与诸葛亮会面。'], ['会谈时', '陈述形势', '诸葛亮分析荆州、益州、孙权与曹操各方形势，并陈述相应部署。'], ['会谈后', '受邀出仕', '刘备邀请诸葛亮共同处理军政事务，诸葛亮随其出仕。']]],
  'three-kingdoms-0207-guo-jia-zu': ['郭嘉随军北征后病逝', '207年，郭嘉随曹操北征乌桓，军至柳城后病重。郭嘉去世时三十八岁，曹操前往吊丧并为之哀悼。', [['建安十二年', '随军北征', '郭嘉随曹操军队北征乌桓，参与行军谋划。'], ['柳城', '病情加重', '曹军抵达柳城一带后，郭嘉病情加重。'], ['同年', '郭嘉去世', '郭嘉因病去世，时年三十八岁。'], ['丧事期间', '曹操吊丧', '曹操前往郭嘉丧所吊祭，并向其旧属表示哀悼。']]],
  'three-kingdoms-0209-liu-bei-jie-zhou': ['刘备取荆南四郡并驻公安', '209年，刘备表刘琦为荆州刺史后，南下攻取武陵、长沙、桂阳、零陵四郡。刘琦去世后，荆州部众推刘备为荆州牧，刘备驻公安，并向孙权请求统督荆州。', [['赤壁战后', '表刘琦为刺史', '刘备上表推举刘琦担任荆州刺史。'], ['建安十四年', '取得荆南四郡', '刘备向南行动，武陵、长沙、桂阳、零陵四郡相继归附。'], ['刘琦死后', '推为荆州牧', '刘琦病死后，荆州部众推举刘备担任荆州牧。'], ['公安', '向孙权请求荆州', '刘备驻屯公安，并与孙权交涉荆州的军政管辖。']]],
  'three-kingdoms-0210-zhou-yu-zu': ['周瑜病逝并举荐鲁肃', '210年，周瑜在巴丘病逝，年三十六。周瑜临终向孙权推荐鲁肃接替其军政职任，孙权为周瑜举哀。', [['建安十五年', '行至巴丘', '周瑜在行军途中抵达巴丘，病情加重。'], ['病重时', '举荐鲁肃', '周瑜向孙权上书，推荐鲁肃接替自己的职任。'], ['巴丘', '周瑜去世', '周瑜因病去世，时年三十六岁。'], ['其后', '孙权举哀', '孙权为周瑜举行丧礼，并任用鲁肃接续相关军政事务。']]],
  'three-kingdoms-0214-pang-tong-zu': ['庞统攻雒城时中箭身亡', '214年，刘备军围攻雒城，庞统率军攻城时中流矢而死，年三十六。刘备军随后继续进攻，成都在同年向刘备投降。', [['建安十九年', '围攻雒城', '刘备军包围雒城，继续向成都方向推进。'], ['攻城时', '庞统中箭', '庞统率军进攻城池时被流矢射中。'], ['军中', '庞统去世', '庞统因伤去世，时年三十六岁。'], ['其后', '继续攻成都', '刘备军继续向成都推进，刘璋在同年投降。']]],
  'three-kingdoms-0215-guan-yu-dan-dao': ['鲁肃与关羽会谈荆州归属', '215年，孙权命鲁肃与关羽会面商议荆州归属。双方军队相隔百步驻扎，鲁肃要求各自只带单刀相会；会面中鲁肃责问关羽，关羽以军国事务作答。', [['建安二十年', '约定会面', '孙权命鲁肃约见关羽，商议荆州郡县的归属。'], ['会场外', '军队分驻', '双方军队相隔百步驻扎，避免士卒直接接触。'], ['会面时', '单刀入会', '鲁肃要求双方将领只携带单刀进入会场。'], ['席间', '交涉荆州', '鲁肃向关羽责问荆州问题，关羽就军国事务作答。']]],
  'three-kingdoms-0215-cao-cao-han-zhong': ['曹操取汉中后未继续攻蜀', '215年，曹操进军汉中，张鲁率众投降，曹操任张鲁为镇南将军并封阆中侯。司马懿、刘晔建议趁势进攻益州，曹操没有继续向蜀地进军。', [['建安二十年', '进军汉中', '曹操率军进入汉中，张鲁撤离后又派人请降。'], ['受降后', '安置张鲁', '曹操接受张鲁投降，任其为镇南将军并封阆中侯。'], ['汉中', '群臣建议攻蜀', '司马懿、刘晔建议曹操利用军势继续进攻益州。'], ['其后', '停止南进', '曹操没有采纳继续攻蜀的建议，留军守汉中后返回。']]],
  'three-kingdoms-0215-zhang-he-ba-xi': ['张郃入巴西，张飞破之于宕渠', '215年，曹操留夏侯渊、张郃守汉中，张郃另率军进入巴东、巴西，迁徙当地居民至汉中。张郃进军宕渠后与张飞交战，军队受山道阻隔而败，退回南郑。', [['取得汉中后', '张郃进入巴西', '张郃另率军进入巴东、巴西，向刘备控制地区推进。'], ['巴西', '迁徙居民', '张郃将巴西、巴东部分居民迁往汉中。'], ['宕渠', '与张飞交战', '张郃进军宕渠，张飞率军从别道迎击。'], ['交战后', '退回南郑', '张郃军在狭窄山道中前后不能相救，兵败后退回南郑。']]],
  'three-kingdoms-0219-liu-bei-han-zhong': ['刘备取得汉中并进位汉中王', '219年，刘备在定军山击败曹军，夏侯渊战死。曹操自长安出斜谷增援，刘备据险不战；曹操退军后，刘备取得汉中，并进位汉中王。', [['定军山', '夏侯渊战死', '刘备军与曹军在定军山交战，夏侯渊在战事中死亡。'], ['其后', '曹操增援', '曹操从长安出斜谷进入汉中，准备与刘备军交战。'], ['汉中', '刘备据险', '刘备收拢军队据守险要，曹操未能迫使其决战。'], ['建安二十四年', '刘备进位', '曹操撤出汉中后，刘备控制当地并进位汉中王。']]],
  'three-kingdoms-0208-cao-cao-kong-rong': ['孔融被曹操处死', '208年，路粹上书列举孔融罪状，曹操下令收捕孔融。孔融被处死，其妻子儿女亦遭杀害。', [['建安十三年', '路粹上奏', '路粹向曹操上书，列举孔融的言行并指控其罪状。'], ['其后', '下令收捕', '曹操采纳奏报，下令将孔融收捕入狱。'], ['许都', '孔融被处死', '孔融被处以死刑。'], ['同案', '家属遇害', '孔融的妻子和儿女在案件处理过程中一并被杀。']]],
  'three-kingdoms-0216-cao-cao-cui-yan': ['崔琰被下狱后赐死', '216年，曹操以崔琰有怨谤不逊之语为由，将崔琰收付狱中，施髡刑并遣送服役。崔琰言辞不屈，曹操随后赐其死。', [['建安二十一年', '崔琰获罪', '曹操以崔琰书信言辞有怨谤不逊之意为由追究其罪。'], ['其后', '下狱服刑', '崔琰被收付狱中，施以髡刑并遣送服役。'], ['狱中', '言辞不屈', '崔琰在受刑后仍保持原有言辞和举止。'], ['结案时', '曹操赐死', '曹操认为处分未能使崔琰屈服，随后下令赐死。']]],
  'three-kingdoms-0219-cao-cao-yang-xiu': ['杨修被曹操处死', '219年，曹操以杨修泄露教令、私下交结诸侯为由，将杨修收捕并处死。杨修之父杨彪因而受到牵连，后来获准免罪。', [['建安二十四年', '提出指控', '曹操以泄露教令、交结诸侯等罪名指控杨修。'], ['其后', '收捕处死', '杨修被收捕，并按照曹操的命令处死。'], ['案件延伸', '杨彪受牵连', '杨修之父杨彪因儿子案件受到追究。'], ['结案后', '杨彪免罪', '杨彪后来获得免罪，没有与杨修一同被处死。']]],
  'three-kingdoms-0211-cao-cao-guan-zhong': ['曹操破马超、韩遂联军于关中', '211年，曹操遣钟繇西向讨张鲁，马超、韩遂等关中将领因而聚兵反抗。曹操亲率军队进入关中，在潼关、渭水一带与联军交战，马超、韩遂部众溃散。', [['建安十六年', '钟繇西进', '曹操命钟繇率军向西，准备从关中方向进攻汉中的张鲁。'], ['关中', '诸将起兵', '马超、韩遂等关中将领怀疑曹军将攻击自己，联合起兵据守潼关。'], ['潼关与渭水', '曹操亲征', '曹操率军渡河进入关中，在潼关、渭水一带与联军交战。'], ['交战后', '联军溃散', '马超、韩遂所率联军战败，各自率余部撤离。']]],
  'three-kingdoms-0214-cao-cao-fu-hou': ['伏皇后被曹操下令处死', '214年，曹操以伏皇后与其父伏完谋划反叛为由，遣华歆率兵入宫收捕伏后。伏后被处死，伏氏宗族中多人同时遭杀。', [['建安十九年', '追究伏氏', '曹操以伏皇后与伏完曾谋划反叛为由，下令追究伏氏。'], ['宫中', '华歆收捕', '华歆率兵进入宫中搜捕伏皇后，并将其带走。'], ['其后', '伏后被杀', '伏皇后被处死。'], ['同案', '伏氏多人遇害', '伏皇后的兄弟和宗族多人在案件处理中被杀。']]],
  'three-kingdoms-0217-cao-pi-tai-zi': ['曹丕被立为魏太子', '217年，曹操立曹丕为魏太子。曹丕此前任五官中郎将，与曹植之间已有宾客、文学之士分别依附的局面；册立后，魏国继承人确定为曹丕。', [['建安年间', '曹丕任五官中郎将', '曹丕担任五官中郎将，参与魏国军政事务。'], ['册立前', '曹丕曹植竞争', '曹丕、曹植各有宾客和文学之士依附，围绕继承形成竞争。'], ['建安二十二年', '册立魏太子', '曹操决定立曹丕为魏太子。'], ['册立后', '继承人确定', '魏国的法定继承人由册立程序确定为曹丕。']]],
  'three-kingdoms-0218-cao-cao-geng-ji': ['耿纪、韦晃在许都起兵失败', '218年，少府耿纪、司直韦晃在许都起兵反曹，焚烧丞相长史王必营垒。王必与典农中郎将严匡率军反击，耿纪、韦晃等人被杀。', [['建安二十三年', '许都起兵', '少府耿纪、司直韦晃等人在许都发动武装行动。'], ['起兵时', '焚烧营垒', '起兵者进攻并焚烧丞相长史王必的营垒。'], ['其后', '王必严匡反击', '王必与典农中郎将严匡组织军队反击。'], ['平乱后', '耿纪韦晃被杀', '起兵失败，耿纪、韦晃等参与者被捕并处死。']]]
};

const HAN_SUMMARY_EXPANSIONS = {
  'three-kingdoms-0197-cao-cao-zhang-xiu': '张绣仍控制宛城。',
  'three-kingdoms-0200-liu-bei-yuan-shao': '此后刘备又离开袁军前往汝南。',
  'three-kingdoms-0200-guan-yu-jiang-cao': '曹操任关羽为偏将军，并按照礼节相待。',
  'three-kingdoms-0201-liu-bei-liu-biao': '刘备此后在荆州居留数年。',
  'three-kingdoms-0207-guo-jia-zu': '曹操又上表追述郭嘉任职期间的功劳。',
  'three-kingdoms-0208-cao-cao-kong-rong': '孔融当时担任少府；路粹的奏章还指称孔融招合徒众、欲图不轨。',
  'three-kingdoms-0210-zhou-yu-zu': '鲁肃随后接管周瑜所领部众。',
  'three-kingdoms-0214-cao-cao-fu-hou': '伏皇后所生的两位皇子也被鸩杀。',
  'three-kingdoms-0214-pang-tong-zu': '庞统后来被追赐关内侯。',
  'three-kingdoms-0216-cao-cao-cui-yan': '案件起于崔琰回复杨训的书信，曹操将信中“时乎时乎，会当有变时”解为怨谤。',
  'three-kingdoms-0219-cao-cao-yang-xiu': '此事发生在曹操从汉中还师以后。'
};

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const dynastyFile = (dynastyId, file) => path.join(DATA_ROOT, dynastyId, file);

function sourceWorkCount(detail) {
  return new Set((detail?.evidence || []).map((source) => {
    const title = String(source.title || '').trim();
    return title.match(/《[^\u300b]+》/)?.[0] || title.split('·')[0].trim();
  }).filter(Boolean)).size;
}

function formatYear(year) {
  return year < 0 ? `前${Math.abs(year)}年` : `${year}年`;
}

function makePeriod([id, name, start, end, relation]) {
  return {
    id,
    name,
    years: `${formatYear(start)}—${formatYear(end)}`,
    start,
    end,
    relation,
    status: 'published'
  };
}

function relationForRange(year, officialRange) {
  if (year < officialRange.start) return 'prelude';
  if (year > officialRange.end) return 'continuation';
  return 'official';
}

async function moveEvents(sourceId, targetId, predicate) {
  const sourceEventsFile = dynastyFile(sourceId, 'events.json');
  const targetEventsFile = dynastyFile(targetId, 'events.json');
  const sourceDetailsFile = dynastyFile(sourceId, 'details.json');
  const targetDetailsFile = dynastyFile(targetId, 'details.json');
  const sourceProcessesFile = dynastyFile(sourceId, 'processes.json');
  const targetProcessesFile = dynastyFile(targetId, 'processes.json');
  const [sourceEvents, targetEvents, sourceDetails, targetDetails, sourceProcesses, targetProcesses] = await Promise.all([
    readJson(sourceEventsFile), readJson(targetEventsFile), readJson(sourceDetailsFile), readJson(targetDetailsFile), readJson(sourceProcessesFile), readJson(targetProcessesFile)
  ]);
  const moved = sourceEvents.filter(predicate);
  const movedIds = new Set(moved.map((event) => event.id));
  if (!moved.length) return [];
  for (const event of moved) {
    if (targetEvents.some((candidate) => candidate.id === event.id)) throw new Error(`目标分片已有事件：${event.id}`);
    targetEvents.push(event);
    targetDetails[event.id] = sourceDetails[event.id];
    if (sourceProcesses[event.id]) targetProcesses[event.id] = sourceProcesses[event.id];
    delete sourceDetails[event.id];
    delete sourceProcesses[event.id];
  }
  await Promise.all([
    writeJson(sourceEventsFile, sourceEvents.filter((event) => !movedIds.has(event.id))),
    writeJson(targetEventsFile, targetEvents),
    writeJson(sourceDetailsFile, sourceDetails),
    writeJson(targetDetailsFile, targetDetails),
    writeJson(sourceProcessesFile, sourceProcesses),
    writeJson(targetProcessesFile, targetProcesses)
  ]);
  return moved.map((event) => event.id);
}

async function removeEvent(dynastyId, eventId) {
  const files = ['events.json', 'details.json', 'processes.json'];
  const [events, details, processes] = await Promise.all(files.map((file) => readJson(dynastyFile(dynastyId, file))));
  await Promise.all([
    writeJson(dynastyFile(dynastyId, 'events.json'), events.filter((event) => event.id !== eventId)),
    (delete details[eventId], writeJson(dynastyFile(dynastyId, 'details.json'), details)),
    (delete processes[eventId], writeJson(dynastyFile(dynastyId, 'processes.json'), processes))
  ]);
}

function projectStory(event) {
  const projection = {
    id: event.id,
    year: event.year,
    date: event.date,
    temporal: event.temporal,
    afterEventIds: event.afterEventIds,
    title: event.title,
    summary: event.summary,
    people: event.people,
    places: event.places,
    topics: event.topics,
    sourceCount: event.sourceCount,
    major: event.major,
    kind: event.kind
  };
  if (event.kind === 'process') projection.processCount = event.processCount;
  if (event.regimeIds) projection.regimeIds = event.regimeIds;
  return projection;
}

function personProjectionId(dynastyId, name) {
  let hash = 2166136261;
  for (const character of name) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `${dynastyId}-projection-${(hash >>> 0).toString(16)}`;
}

function rebuildPersonProjection(record, personId, name, periodName, events) {
  const ordered = [...events].sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
  const first = ordered[0];
  const last = ordered.at(-1);
  const titles = ordered.slice(0, 3).map((event) => `“${event.title}”`).join('、');
  const identity = record?.profile?.identity || `${periodName}时期事件参与者`;
  return {
    ...(record || {}),
    profile: {
      ...(record?.profile || {}),
      id: personId,
      name,
      period: periodName,
      identity,
      bio: `${name}在本库${periodName}时间线中参与${titles}等节点；人物页只收录当前分片内与其直接相关的事件。`,
      arc: `当前分片收录${ordered.length}个相关事件，时间从${formatYear(first.year)}至${formatYear(last.year)}。`
    },
    detail: {
      ...(record?.detail || {}),
      id: personId,
      lifespan: `本分片史料活动期：${formatYear(first.year)}—${formatYear(last.year)}`,
      roles: [...new Set([identity, ...ordered.flatMap((event) => event.topics || [])])].slice(0, 8),
      lifeStages: ordered.map((event) => ({
        years: event.date || formatYear(event.year),
        title: event.title,
        text: event.summary
      })),
      sourceNote: '人物页沿用其参与事件的史料证据边界。'
    },
    story: ordered.map(projectStory),
    processActions: [],
    connections: []
  };
}

async function synchronizeMigratedPeople({ targetId, sourceId, periodName, eventPredicate }) {
  const targetPeopleFile = dynastyFile(targetId, 'people.json');
  const sourcePeopleFile = dynastyFile(sourceId, 'people.json');
  const [targetEvents, sourceEvents, targetPeople, sourcePeople] = await Promise.all([
    readJson(dynastyFile(targetId, 'events.json')),
    readJson(dynastyFile(sourceId, 'events.json')),
    readJson(targetPeopleFile),
    readJson(sourcePeopleFile)
  ]);
  const selectedEvents = targetEvents.filter(eventPredicate);
  const requiredNames = new Set(selectedEvents.flatMap((event) => event.people || []));
  const sourceNames = new Set(sourceEvents.flatMap((event) => event.people || []));
  const findEntry = (records, name) => Object.entries(records).find(([, record]) => record.profile?.name === name);

  for (const name of requiredNames) {
    const relevantEvents = targetEvents.filter((event) => event.people?.includes(name));
    const targetEntry = findEntry(targetPeople, name);
    const sourceEntry = findEntry(sourcePeople, name);
    let personId = targetEntry?.[0] || sourceEntry?.[0] || personProjectionId(targetId, name);
    if (targetPeople[personId] && targetPeople[personId].profile?.name !== name) personId = personProjectionId(targetId, name);
    targetPeople[personId] = rebuildPersonProjection(targetEntry?.[1] || sourceEntry?.[1], personId, name, periodName, relevantEvents);
  }

  for (const [personId, record] of Object.entries(sourcePeople)) {
    const name = record.profile?.name;
    if (requiredNames.has(name) && !sourceNames.has(name)) delete sourcePeople[personId];
  }

  await Promise.all([writeJson(targetPeopleFile, targetPeople), writeJson(sourcePeopleFile, sourcePeople)]);
}

const manifestFile = path.join(DATA_ROOT, 'manifest.json');
const manifest = await readJson(manifestFile);

await moveEvents('three-kingdoms', 'han', (event) => event.year < 220);
await moveEvents('zhou', 'qin', (event) => Object.hasOwn(QIN_CORRECTIONS, event.id));
await removeEvent('tang', 'tang-0617-liyuan-jinyang');

const qinEvents = await readJson(dynastyFile('qin', 'events.json'));
const qinDetails = await readJson(dynastyFile('qin', 'details.json'));
for (const event of qinEvents) {
  const correction = QIN_CORRECTIONS[event.id];
  if (!correction) continue;
  event.year = correction.year;
  event.date = correction.date;
  event.title = correction.title;
  event.summary = correction.summary;
  event.temporal = {
    start: { year: correction.year, month: null, day: null, leapMonth: null },
    end: null,
    calendar: 'unknown',
    precision: 'year',
    certainty: correction.date.includes('约') ? 'probable' : 'confirmed'
  };
  qinDetails[event.id] = {
    id: event.id,
    chronology: correction.chronology.map(([marker, title, text]) => ({ marker, title, text })),
    evidence: correction.evidence.map(([title, url]) => ({ title, url })),
    disputes: []
  };
  event.sourceCount = 2;
}
await Promise.all([
  writeJson(dynastyFile('qin', 'events.json'), qinEvents),
  writeJson(dynastyFile('qin', 'details.json'), qinDetails)
]);

const hanEvents = await readJson(dynastyFile('han', 'events.json'));
const hanDetails = await readJson(dynastyFile('han', 'details.json'));
const hanProcesses = await readJson(dynastyFile('han', 'processes.json'));
const hanById = new Map(hanEvents.map((event) => [event.id, event]));
for (const [eventId, [title, summary, chronology]] of Object.entries(HAN_EVENT_FIXES)) {
  const event = hanById.get(eventId);
  if (!event) throw new Error(`汉分片缺少待修事件：${eventId}`);
  event.title = title;
  event.summary = `${summary}${HAN_SUMMARY_EXPANSIONS[eventId] || ''}`;
  hanDetails[eventId].chronology = chronology.map(([marker, stepTitle, text]) => ({ marker, title: stepTitle, text }));
}

const mergeRedirects = new Map([
  ['three-kingdoms-0200-guan-yu-yan-liang', 'han-0200-guandu'],
  ['three-kingdoms-0208-liu-biao-zu', 'han-0208-red-cliffs'],
  ['three-kingdoms-0214-fa-zheng-shu-jun-shou', 'han-214-chengdu'],
  ['three-kingdoms-0219-guan-yu-fan-cheng', 'han-0219-guan-yu-bei-fa'],
  ['three-kingdoms-0219-lv-meng-jing-zhou', 'han-0219-guan-yu-bei-fa'],
  ['three-kingdoms-0200-sun-quan-chu-zheng', 'three-kingdoms-0200-sun-ce-yu-ci'],
  ['three-kingdoms-0215-cao-cao-bu-qu-shu', 'three-kingdoms-0215-cao-cao-han-zhong'],
  ['three-kingdoms-0215-zhang-fei-zhang-he', 'three-kingdoms-0215-zhang-he-ba-xi']
]);
for (const [removedId, targetId] of mergeRedirects) {
  const removed = hanById.get(removedId);
  const target = hanById.get(targetId);
  if (!target) throw new Error(`合并目标不存在：${targetId}`);
  if (!removed) continue;
  target.people = [...new Set([...(target.people || []), ...(removed.people || [])])];
  target.places = [...new Set([...(target.places || []), ...(removed.places || [])])];
  target.topics = [...new Set([...(target.topics || []), ...(removed.topics || [])])];
}

const redCliffsDetail = hanDetails['han-0208-red-cliffs'];
redCliffsDetail.evidence = [...new Map(redCliffsDetail.evidence.map((source) => [source.url || source.title, source])).values()];
if (!redCliffsDetail.evidence.some((source) => source.url === 'https://zh.wikisource.org/zh-hans/三國志/卷006')) {
  redCliffsDetail.evidence.push({ title: '《三国志·刘表传》', url: 'https://zh.wikisource.org/zh-hans/三國志/卷006' });
}
hanById.get('han-0208-red-cliffs').sourceCount = sourceWorkCount(redCliffsDetail);
const chengduDetail = hanDetails['han-214-chengdu'];
if (!chengduDetail.chronology.some((step) => step.title === '任命益州官员')) {
  chengduDetail.chronology.push({
    marker: '接收成都后',
    title: '任命益州官员',
    text: '刘备领益州牧，任命法正为蜀郡太守、扬武将军，并继续任用益州原有官员。'
  });
}
if (!chengduDetail.evidence.some((source) => source.url?.endsWith('/卷037'))) {
  chengduDetail.evidence.push({ title: '《三国志·庞统法正传》', url: 'https://zh.wikisource.org/zh-hans/三國志/卷037' });
}
hanById.get('han-214-chengdu').sourceCount = sourceWorkCount(chengduDetail);
const guanYuDetail = hanDetails['han-0219-guan-yu-bei-fa'];
const lastGuanYuStep = guanYuDetail.chronology.at(-1);
lastGuanYuStep.title = '关羽兵败身亡';
lastGuanYuStep.text = '吕蒙安抚关羽将士家属，关羽回军途中部众陆续离散；关羽退至麦城后，与关平被潘璋部将马忠擒获，随后死于临沮。';

const removedHanIds = new Set(mergeRedirects.keys());
for (const eventId of removedHanIds) {
  delete hanDetails[eventId];
  delete hanProcesses[eventId];
}
await Promise.all([
  writeJson(dynastyFile('han', 'events.json'), hanEvents.filter((event) => !removedHanIds.has(event.id))),
  writeJson(dynastyFile('han', 'details.json'), hanDetails),
  writeJson(dynastyFile('han', 'processes.json'), hanProcesses)
]);

const qinPreludeIds = new Set(Object.keys(QIN_CORRECTIONS));
await synchronizeMigratedPeople({
  targetId: 'qin',
  sourceId: 'zhou',
  periodName: '秦',
  eventPredicate: (event) => qinPreludeIds.has(event.id)
});
await synchronizeMigratedPeople({
  targetId: 'han',
  sourceId: 'three-kingdoms',
  periodName: '汉',
  eventPredicate: (event) => event.id.startsWith('three-kingdoms-') && event.year < 220
});

const allEvents = new Map();
let eventCount = 0;
let personCount = 0;
let subEventCount = 0;
for (const dynasty of manifest.dynasties) {
  const scope = DYNASTY_SCOPES[dynasty.id];
  if (!scope) throw new Error(`缺少朝代范围配置：${dynasty.id}`);
  dynasty.officialRange = scope.officialRange;
  if (scope.periods) dynasty.periods = scope.periods.map(makePeriod);
  else dynasty.periods = dynasty.periods.map((period) => ({
    ...period,
    relation: relationForRange(period.start, scope.officialRange)
  }));
  dynasty.coverageRange = {
    start: dynasty.periods[0].start,
    end: dynasty.periods[dynasty.periods.length - 1].end
  };
  for (const period of dynasty.periods) period.relationLabel = PERIOD_RELATION_LABEL[period.relation];

  const [events, details, processes, people] = await Promise.all([
    readJson(dynastyFile(dynasty.id, 'events.json')),
    readJson(dynastyFile(dynasty.id, 'details.json')),
    readJson(dynastyFile(dynasty.id, 'processes.json')),
    readJson(dynastyFile(dynasty.id, 'people.json'))
  ]);
  events.sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
  await writeJson(dynastyFile(dynasty.id, 'events.json'), events);
  for (const event of events) {
    if (allEvents.has(event.id)) throw new Error(`全站重复事件 ID：${event.id}`);
    allEvents.set(event.id, event);
  }
  dynasty.counts = {
    events: events.length,
    details: Object.keys(details).length,
    processes: Object.keys(processes).length,
    people: Object.keys(people).length
  };
  eventCount += events.length;
  personCount += Object.keys(people).length;
  subEventCount += Object.values(processes).reduce((sum, process) => sum + (process.subevents?.length || 0), 0);
}

const redirects = new Map([
  ['tang-0617-liyuan-jinyang', 'sui-0617-liyuan-jinyang'],
  ...mergeRedirects
]);
for (const dynasty of [...manifest.dynasties.map((item) => item.id), 'shared']) {
  const peopleFile = dynastyFile(dynasty, 'people.json');
  const people = await readJson(peopleFile);
  const localEventIds = dynasty === 'shared'
    ? null
    : new Set((await readJson(dynastyFile(dynasty, 'events.json'))).map((event) => event.id));
  for (const record of Object.values(people)) {
    if (!Array.isArray(record.story)) continue;
    const unique = new Map();
    for (const story of record.story) {
      const originalId = typeof story === 'string' ? story : story.id;
      const eventId = redirects.get(originalId) || originalId;
      const event = allEvents.get(eventId);
      if (event && (!localEventIds || localEventIds.has(eventId))) unique.set(eventId, projectStory(event));
    }
    record.story = [...unique.values()];
  }
  await writeJson(peopleFile, people);
}

const sharedPeople = await readJson(dynastyFile('shared', 'people.json'));
personCount += Object.keys(sharedPeople).length;
manifest.version = VERSION;
manifest.schemaVersion = SCHEMA_VERSION;
manifest.eventCount = eventCount;
manifest.personCount = personCount;
manifest.subEventCount = subEventCount;
await writeJson(manifestFile, manifest);

const packageFile = path.join(SITE_ROOT, 'package.json');
const packageJson = await readJson(packageFile);
packageJson.version = VERSION;
await writeJson(packageFile, packageJson);

const indexFile = path.join(SITE_ROOT, 'index.html');
const indexHtml = await readFile(indexFile, 'utf8');
await writeFile(indexFile, indexHtml
  .replace(/<span class="version" id="version">[^<]+<\/span>/, `<span class="version" id="version">${VERSION}</span>`)
  .replace(/schemaVersion!==\d+/g, `schemaVersion!==${SCHEMA_VERSION}`)
  .replace(/需要 schema \d+/g, `需要 schema ${SCHEMA_VERSION}`));

console.log(`schema v${SCHEMA_VERSION} migration complete: ${eventCount} events, ${subEventCount} subevents, version ${VERSION}`);
