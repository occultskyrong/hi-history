import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(SITE_ROOT, 'data', 'dynasties');
const VERSION = JSON.parse(await readFile(path.join(SITE_ROOT, 'package.json'), 'utf8')).version;
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const unique = (values) => [...new Set((values || []).filter(Boolean))];
const sourceWorkCount = (detail) => new Set((detail?.evidence || []).map((source) => {
  const title = String(source.title || '').trim();
  return title.match(/《[^》]+》/u)?.[0] || title.split('·')[0].trim();
}).filter(Boolean)).size;

const details = (chronology, evidence, disputes = []) => ({ chronology, evidence, disputes });
const step = (marker, title, text) => ({ marker, title, text });
const source = (title, url) => ({ title, url });

const CONTENT = {
  'three-kingdoms-0228-jieting-defeat-and-command-accountability': {
    event: {
      date: '蜀汉建兴六年（228年）春',
      title: '街亭失守与诸葛亮自贬',
      summary: '228年春，诸葛亮率蜀军攻祁山，以赵云、邓芝据箕谷为疑军，命马谡督军守街亭。马谡舍水上山，张郃断其汲道后击溃蜀军；王平收拢散兵。诸葛亮因失去前进据点撤回汉中，处死马谡并上疏自贬。',
      topics: ['北伐', '街亭之战', '军法']
    },
    detail: details([
      step('建兴六年春', '蜀军分道进至祁山、箕谷', '诸葛亮扬言由斜谷取郿，命赵云、邓芝率偏军据箕谷牵制曹真，自己率主力攻祁山。南安、天水、安定三郡一度响应，魏明帝前往长安，命张郃率军西进。'),
      step('街亭部署', '马谡舍水上山', '诸葛亮命马谡督诸军前往街亭。马谡没有依凭城郭和水源列营，而把主力部署在山上；王平多次劝阻未被采纳。张郃到达后控制水道，使山上蜀军无法汲水。'),
      step('街亭交战', '张郃击溃马谡军', '张郃乘蜀军缺水发动进攻，马谡所部溃散。王平率本部千余人鸣鼓自守，张郃疑有伏兵而没有逼近；王平随后收合各营散兵，整队撤回。'),
      step('撤军与问责', '诸葛亮撤回汉中并自贬', '街亭失守后，蜀军主力无法继续在陇右立足。诸葛亮迁西县千余家返回汉中，依军法处置马谡，并上疏承认用人失当、请求自贬三等；刘禅下诏以右将军行丞相事。')
    ], [
      source('《三国志》卷三十五·诸葛亮传', 'https://zh.wikisource.org/wiki/三國志/卷35'),
      source('《资治通鉴》卷七十一', 'https://zh.wikisource.org/wiki/資治通鑑/卷071')
    ])
  },
  'southern-northern-dynasties-0439-north-unified': {
    event: {
      date: '北魏太延五年（439年）',
      title: '北魏攻灭北凉并统一北方',
      summary: '439年六月，北魏太武帝拓跋焘发兵进攻北凉，八月越过贺兰山，进抵北凉都城姑臧。九月，北凉王沮渠牧犍率文武出降，魏军接收姑臧及河西诸郡；北凉政权终结，北魏控制北方主要政权和河西走廊。',
      people: ['拓跋焘', '沮渠牧犍'],
      places: ['平城', '贺兰山', '姑臧', '河西走廊'],
      topics: ['北魏', '北凉', '统一战争']
    },
    detail: details([
      step('太延五年六月', '北魏决定进攻北凉', '拓跋焘召集群臣讨论凉州用兵，随后从平城出发。魏军向西越过阴山、贺兰山一线，征发沿途兵粮，目标指向北凉都城姑臧。'),
      step('同年八月', '魏军进入河西', '北魏军穿越河西东部，击破北凉外围守军并逼近姑臧。北凉内部有人主张固守或求援，沮渠牧犍遣使请和，没有阻止魏军继续推进。'),
      step('同年九月', '沮渠牧犍出降', '魏军包围姑臧后，沮渠牧犍率宗族和文武官员出城投降。拓跋焘进入姑臧，接收北凉的户籍、仓库和郡县，北凉作为独立政权终止。'),
      step('姑臧接收后', '北魏控制河西主要州郡', '北魏把北凉原辖河西地区纳入州郡和军镇体系，并迁徙部分宗族、官吏和工匠。北方当时仍有地方势力活动，但与北魏并立的主要十六国政权已经消失。')
    ], [
      source('《魏书》卷四上·世祖纪', 'https://zh.wikisource.org/zh-hans/魏書/卷004上'),
      source('《资治通鉴》卷一百二十三', 'https://zh.wikisource.org/zh-hans/資治通鑑/卷123')
    ])
  },
  'sui-0588-chen-di-captured-detail': {
    event: {
      date: '隋开皇八年（588年）三月至十月',
      title: '隋文帝下诏伐陈并部署九路大军',
      summary: '588年三月，隋文帝杨坚发布伐陈诏书；十月，任命晋王杨广、秦王杨俊和杨素为行军元帅，调九十名总管、五十一万八千人，从六合、襄阳、信州等地分路集结。各军受杨广节度，准备沿长江上中下游同时进攻陈朝。',
      people: ['杨坚', '杨广', '杨俊', '杨素', '高颎', '陈叔宝'],
      places: ['长安', '六合', '襄阳', '信州', '长江', '建康'],
      topics: ['隋灭陈', '军事动员', '统一战争']
    },
    detail: details([
      step('开皇八年三月', '杨坚发布伐陈诏书', '隋文帝在诏书中列举陈后主政务和边境问题，正式宣布将对陈朝用兵。隋廷随后继续准备舟船、粮械和沿江军镇，使此前的边境部署转入全国性军事动员。'),
      step('同年秋', '各路军队与物资向江北集中', '隋朝从关中、荆襄、淮南和巴蜀调集水陆军，整备战船、粮食和军械。高颎参与中枢军务，长江上游、中游和下游的出兵方向分别由不同主将负责。'),
      step('同年十月', '任命三名行军元帅', '杨坚命晋王杨广、秦王杨俊、清河公杨素为行军元帅。杨广出六合，杨俊出襄阳，杨素出信州，韩擒虎、贺若弼等由庐江、吴州等地进军。'),
      step('誓师前后', '九十总管受杨广节度', '此次动员合九十名总管、五十一万八千人，各路名义上受杨广节度。杨坚在太庙告祭并为南征将士饯行，军队在当年冬季进入渡江前的最后部署。')
    ], [
      source('《隋书》卷二·高祖纪下', 'https://zh.wikisource.org/zh-hans/隋書/卷02'),
      source('《资治通鉴》卷一百七十六', 'https://zh.wikisource.org/zh-hans/資治通鑑/卷176')
    ])
  },
  'song-0969-song-beifa-beihan-fail': {
    event: {
      year: 969,
      date: '宋开宝二年（969年）二月至闰五月',
      temporal: { start: { year: 969, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      title: '宋太祖亲征北汉后撤军',
      summary: '969年二月，宋太祖赵匡胤调李继勋、党进、曹彬等分路进攻北汉并亲征太原。宋军四面筑营，引汾水、晋祠水灌城，多次攻城未克；北汉军守城，辽军又从北面策应。闰五月，宋廷采纳班师建议，迁河东民户后撤回。',
      people: ['赵匡胤', '刘继元', '李继勋', '党进', '曹彬', '杨业'],
      places: ['太原', '汾河', '晋祠', '阳曲'],
      topics: ['北汉', '太原围城', '宋辽军事']
    },
    detail: details([
      step('开宝二年二月', '宋军分路出征', '赵匡胤命李继勋为河东行营前军都部署，党进为副，曹彬为都监，另派军队控制石岭关、汾州和北面道路，并安排韩仲赟等防备契丹。二月下旬，赵匡胤从开封亲征。'),
      step('同年三月', '四面筑营并引水灌城', '李继勋先在太原城下击败北汉军。赵匡胤抵达后命军队修筑长连城，分南、西、北、东四面设营，又筑堤壅汾水、决晋祠水灌入城中。'),
      step('四月至五月', '攻城与阻援同时进行', '宋军水陆环攻太原，北汉守军继续抵抗，党进在城东与杨业所率骑兵交战。宋军另在阳曲、定州等地阻击辽军，围城部队仍未能突破太原城防。'),
      step('闰五月', '宋太祖下令班师', '汾水灌入城中后，宋军继续攻城并出现伤亡。赵匡胤采纳太常博士李光赞的班师建议，下令迁河东民户一万户到山东，分遣各军返回镇州、潞州等地，六月回到开封。')
    ], [
      source('《宋史》卷二·太祖纪二', 'https://zh.wikisource.org/wiki/宋史/卷002'),
      source('《续资治通鉴长编》卷十', 'https://zh.wikisource.org/wiki/續資治通鑑長編/卷010')
    ])
  },
  'five-dynasties-0978-wuyue': {
    event: {
      date: '宋太平兴国三年（978年）五月',
      title: '钱俶纳土，吴越并入宋朝',
      summary: '978年，吴越王钱俶入朝开封。五月，钱俶上表献出所辖十三州、一军、八十六县及户籍、军队，宋太宗接受纳土并派官接收两浙。吴越政权停止独立运作，钱俶及宗族留居宋境并接受封授。',
      regimeIds: ['five-dynasties', 'song'],
      topics: ['吴越', '纳土', '政权交接', '两浙接收']
    },
    detail: details([
      step('975年至978年', '南唐灭亡后钱俶继续奉宋', '宋灭南唐后，吴越周边主要地区已由宋控制。钱俶继续使用宋朝年号、遣使入贡，并按宋廷要求赴开封；两浙的军政归属由地方称臣关系转为中枢直接处置。'),
      step('太平兴国三年五月', '钱俶上表献出两浙', '钱俶在开封上表，献出吴越所辖十三州、一军、八十六县，以及户籍、军队等军政资料。宋太宗接受其表，吴越国主对两浙州县的独立统治随之终止。'),
      step('纳土之后', '宋廷接收州县并安置钱氏', '宋廷派官员接收杭州及两浙州县、军队、仓储和户籍，原吴越辖区编入宋朝行政体系。钱俶没有返回杭州恢复旧政权，钱氏宗族和部分旧臣由宋廷封授、安置。')
    ], [
      source('《宋史》卷四百八十·吴越钱氏', 'https://zh.wikisource.org/zh/宋史/卷480'),
      source('《宋史纪事本末》卷十一·吴越归地', 'https://zh.wikisource.org/zh-hans/宋史紀事本末/卷11'),
      source('《涑水记闻》卷二', 'https://zh.wikisource.org/zh-hans/涑水記聞/卷02')
    ])
  },
  'liao-1125-fall': {
    event: {
      date: '辽保大五年（1125年）正月至八月',
      title: '天祚帝被俘与辽亡',
      summary: '1125年正月，辽天祚帝在金军追击下由天德一带转向党项地区。二月，他在应州新城以东被完颜娄室等俘获；八月被押送至金朝，降封海滨王。辽朝以天祚帝为中心的残余政权至此终结。',
      people: ['辽天祚帝', '完颜娄室', '金太宗'],
      places: ['天德', '应州新城', '金上京'],
      regimeIds: ['liao', 'jin'],
      topics: ['辽亡', '金灭辽', '君主被俘']
    },
    detail: details([
      step('保大五年正月', '天祚帝转向党项地区', '金军追击辽天祚帝时，他由天德一带继续向西南移动，途中一度徒步脱逃，并借马行进。随从缺少御寒衣物和粮食，队伍已不能维持完整的朝廷和军队组织。'),
      step('同年二月', '完颜娄室等俘获天祚帝', '天祚帝行至应州新城以东六十里，被金将完颜娄室等俘获。此时辽的上京、中京、西京等核心区域已先后落入金军之手，天祚帝失去继续组织抵抗的条件。'),
      step('同年八月', '押送金朝并降封海滨王', '金军把天祚帝押送至金朝。八月，金廷将他降封为海滨王。辽朝皇帝被金廷控制后，以其名义维系的辽朝残余政权停止运作。')
    ], [
      source('《辽史》卷三十·天祚皇帝四', 'https://zh.wikisource.org/zh-hans/遼史/卷030'),
      source('《金史》卷三·太宗纪', 'https://zh.wikisource.org/zh-hans/金史/卷003')
    ])
  },
  'song-1125-jin-first-siege': {
    event: {
      date: '宋宣和七年至靖康元年（1125—1126年）',
      title: '金军第一次围攻开封',
      summary: '1125年末，金军分东西两路南下；东路军渡过黄河，于1126年正月抵达开封。宋钦宗采纳李纲守城主张，开封守军击退攻城；宋廷同时与金军议和，答应交付财物并割让太原、中山、河间三镇，金军二月撤离城下。',
      people: ['宋徽宗', '宋钦宗', '李纲', '完颜宗望', '张邦昌', '赵构'],
      places: ['开封', '黄河', '牟驼冈'],
      regimeIds: ['song', 'jin'],
      topics: ['宋金战争', '开封围城', '靖康之变前奏']
    },
    detail: details([
      step('宣和七年冬', '金军分东西两路南下', '金军由完颜宗翰、完颜宗望分率东西两路进攻宋境。西路攻太原，东路经燕山南下；宋军在黄河北岸溃散并烧断桥缆，金军使用小舟连续渡河。'),
      step('靖康元年正月', '宋钦宗留守开封', '金军逼近后，宋徽宗离开开封。宰执一度主张宋钦宗出城避敌，李纲请求固守，并组织禁卫和城防。金军驻牟驼冈，进攻宣泽门等处，李纲督军在城上抵抗。'),
      step('正月至二月', '宋廷遣使议和并交质', '宋廷派李棁等人与金军议和，讨论割让太原、中山、河间三镇并交纳金银。张邦昌、康王赵构先后进入金营，随后肃王赵枢被留作人质。姚平仲夜袭金营失败后，金方继续要求履行割地。'),
      step('靖康元年二月', '金军撤离开封', '宋廷同意割让三镇并筹集财物，金军从开封城下撤走。宋廷随后又试图以租赋赎回三镇，并联络辽降将，和议条款没有得到稳定执行。')
    ], [
      source('《宋史》卷二十三·钦宗纪', 'https://zh.wikisource.org/wiki/宋史/卷023'),
      source('《宋史》卷二十四·高宗纪一', 'https://zh.wikisource.org/zh/宋史/卷024'),
      source('《三朝北盟会编》卷二十五', 'https://zh.wikisource.org/zh-hans/三朝北盟會編/卷025')
    ])
  },
  'jin-1217-jin-nanfa': {
    event: {
      date: '金兴定元年、宋嘉定十年（1217年）',
      title: '金军越淮南侵宋境',
      summary: '1217年春，金廷因宋朝岁币未至并发生边境冲突，命乌古论庆寿、完颜赛不等经略南边。四月，金军攻击信阳、光州一带，越过淮河，进攻光州中渡镇并分兵指向樊城；宋军在淮西、京湖各地组织防守，战事延续到当年夏季。',
      people: ['金宣宗', '术虎高琪', '乌古论庆寿', '完颜赛不', '赵扩'],
      places: ['淮河', '信阳', '光州', '中渡镇', '樊城'],
      regimeIds: ['jin', 'song'],
      topics: ['宋金战争', '淮西战事', '京湖防线'],
      temporal: { start: { year: 1217, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'confirmed' }
    },
    detail: details([
      step('兴定元年正月', '金廷讨论是否南伐', '术虎高琪请求向宋朝用兵并扩大疆土，金宣宗起初表示应先守住现有辖境。此时金朝同时承受蒙古军进攻和军粮紧张，南部边境又连续发生双方军民与守军冲突。'),
      step('同年四月', '金廷命将经略南边', '金廷以宋朝岁币未到为由，命乌古论庆寿、完颜赛不等经略南部边境。完颜赛不在信阳一带与宋军交战，随后金军越过淮河，攻击光州沿边关隘。'),
      step('嘉定十年四月', '金军进攻中渡镇和樊城方向', '宋朝记载金军进攻光州中渡镇，拘执榷场官盛允升并将其杀害，又分兵进犯樊城。宋军调动淮西、京湖守军，在光州、襄阳周边阻击来军。'),
      step('同年五月以后', '各路军队撤回或转入边境作战', '乌古论庆寿南伐返回后，金廷因其奏报不实而下令审问。此次出兵没有夺取宋朝的大型州府，双方在淮河和襄汉一线的交战仍继续发生。')
    ], [
      source('《金史》卷十五·宣宗纪中', 'https://zh.wikisource.org/zh-hans/金史/卷15'),
      source('《宋史》卷四十·宁宗纪四', 'https://zh.wikisource.org/wiki/宋史/卷040'),
      source('《续资治通鉴》卷一百六十一', 'https://zh.wikisource.org/zh/續資治通鑑/卷161')
    ])
  },
  'jin-1233-caizhou-shouwei': {
    event: {
      date: '金天兴二年（1233年）六月至十二月',
      title: '金哀宗退守蔡州并遭蒙宋合围',
      summary: '1233年，金哀宗在归德府发生内乱后转往蔡州。蒙古军追至城下，并与南宋约定夹攻；宋将孟珙率军北上，在真阳击败金军后与蒙古军会合。双方围困蔡州、夺取柴潭等外围据点，城内粮食逐渐耗尽，守军坚持至年末。',
      people: ['金哀宗', '孟珙', '塔察儿', '完颜仲德'],
      places: ['归德府', '蔡州', '真阳', '柴潭', '汝水'],
      topics: ['蔡州之战', '蒙宋联军', '金朝末年']
    },
    detail: details([
      step('天兴二年六月', '金哀宗进入蔡州', '金哀宗在归德府发生蒲察官奴之变后离开当地，进入蔡州。蔡州成为金廷最后的驻地，完颜仲德等组织城防，并从周边征集粮食和守军。'),
      step('同年秋', '蒙古军与宋军形成夹攻', '蒙古将塔察儿追击至蔡州，并与南宋方面联系共同进攻。宋廷命孟珙率军参战；孟珙北上途中在真阳、高黄陂一带击败出城或增援的金军，随后与蒙古军会合。'),
      step('围城期间', '联军争夺柴潭等外围据点', '蒙宋两军分别部署在蔡州周边，约定彼此军队不得相犯。孟珙所部进至石桥、柴潭，夺取楼橹并决开蓄水，继续逼近城墙；金军多次出城作战，伤亡和被俘人数增加。'),
      step('天兴二年末', '蔡州粮尽仍未陷落', '长期围困切断了蔡州粮道。城中粮食耗尽，军民以鞍靴、败鼓等煮食，老弱人员分批出城。金廷仍维持守城和朝廷机构，蔡州直到次年正月才被攻破。')
    ], [
      source('《金史》卷十八·哀宗纪下', 'https://zh.wikisource.org/wiki/金史/卷18'),
      source('《宋史》卷四百一十二·孟珙传', 'https://zh.wikisource.org/zh-hans/宋史/卷412')
    ])
  },
  'jin-1234-jinyang-xian': {
    event: {
      date: '金天兴三年、宋端平元年（1234年）正月',
      title: '蔡州城破与金朝灭亡',
      summary: '1234年正月，蒙宋联军以云梯攻入蔡州。城破前，金哀宗把帝位传给完颜承麟，随后在幽兰轩自缢并命近侍焚烧遗体；承麟即位后率众守城，旋即在战斗中被杀。孟珙与蒙古将领分取哀宗遗骨和金廷器物，金朝灭亡。',
      people: ['金哀宗', '完颜承麟', '孟珙', '塔察儿', '完颜仲德'],
      places: ['蔡州', '幽兰轩', '汝水'],
      topics: ['蔡州之战', '金朝灭亡', '蒙宋联军']
    },
    detail: details([
      step('端平元年正月', '蒙宋联军总攻蔡州', '蔡州被围数月后已经断粮。孟珙命宋军衔枚搬运云梯到南门，听鼓登城；宋军从金字楼一带突入，蒙古军也进入城内，守军退向子城继续作战。'),
      step('城破前', '金哀宗传位完颜承麟', '金哀宗认为自己体形较重、不易突围，将帝位传给宗室完颜承麟，希望由其继续组织守城。完颜承麟接受传位并举行简短即位仪式，金哀宗退入幽兰轩。'),
      step('同日', '金哀宗自缢，完颜承麟战死', '金哀宗在幽兰轩自缢，事先命近侍在其死后焚烧遗体。完颜仲德等闻讯投汝水或战死；完颜承麟率余部守卫子城，随后在乱军中被杀。'),
      step('城内战斗结束', '联军接收金廷遗物', '宋将江海俘获参政张天纲，孟珙询问金哀宗所在。奉御完颜经实收取哀宗遗骨，孟珙与蒙古将领分取遗骨、宝玉和印牌，蔡州的金廷机构停止运作。')
    ], [
      source('《金史》卷十八·哀宗纪下', 'https://zh.wikisource.org/wiki/金史/卷18'),
      source('《宋史》卷四百一十二·孟珙传', 'https://zh.wikisource.org/zh-hans/宋史/卷412')
    ])
  },
  'ming-1619-saerhu': {
    event: {
      date: '明万历四十七年（1619年）二月至三月',
      title: '萨尔浒之战',
      summary: '1619年二月，明廷命杨镐统筹辽东军队，分杜松、马林、刘綎、李如柏四路进攻后金。努尔哈赤先集中兵力击溃杜松部，再转攻马林部；刘綎深入阿布达里冈后战死，李如柏奉檄撤回。明军四路会攻失败。',
      people: ['杨镐', '努尔哈赤', '杜松', '马林', '刘綎', '李如柏'],
      places: ['辽阳', '萨尔浒', '吉林崖', '斐芬山', '阿布达里冈'],
      regimeIds: ['ming', 'qing'],
      topics: ['萨尔浒之战', '明金战争', '四路会攻']
    },
    detail: details([
      step('万历四十七年二月', '杨镐部署四路会攻', '杨镐在辽阳誓师，命杜松由抚顺关、马林由开原、刘綎由宽甸、李如柏由清河分别出塞，约定会攻后金都城。四路行军道路、速度和联络条件不同。'),
      step('同年三月初', '杜松部在萨尔浒、吉林崖被歼', '杜松率军先越浑河，把兵力分置萨尔浒山与吉林崖。努尔哈赤集中主力先攻萨尔浒营，再夹击吉林崖；杜松、王宣、赵梦麟等战死，西路军失去指挥。'),
      step('随后', '马林部在斐芬山一带溃败', '马林得知杜松失败后分营据守，潘宗颜另营斐芬山。后金军连续攻击各营，明军火器、车营未能相互支援，马林突围，潘宗颜等战死。'),
      step('三月中旬', '刘綎战死，李如柏撤兵', '刘綎所率南路军深入阿布达里冈，后金军利用缴获的旗帜和信息诱其继续前进，继而发动夹击，刘綎及养子刘招孙等战死。杨镐获知西、北两路已败，急令李如柏撤回，四路会攻终止。')
    ], [
      source('《明史》卷二十一·神宗纪二', 'https://zh.wikisource.org/zh-hans/明史/卷021'),
      source('《满洲实录》卷五', 'https://zh.wikisource.org/zh-hans/滿洲實錄/卷五'),
      source('《明通鉴》卷八十', 'https://zh.wikisource.org/zh-hans/明通鑑/卷080')
    ])
  },
  'ming-1622-guangning': {
    event: {
      date: '明天启二年（1622年）正月',
      title: '广宁失守',
      summary: '1622年正月，后金军西渡辽河进攻明军辽西防线。王化贞发广宁兵出援西平堡，部将孙得功临阵倒戈，刘渠、祁秉忠等战死；败兵退向广宁，王化贞弃城西走，与驻右屯的熊廷弼一同撤入山海关，广宁及辽河以西多处城堡失守。',
      people: ['王化贞', '熊廷弼', '努尔哈赤', '孙得功', '刘渠', '祁秉忠'],
      places: ['辽河', '西平堡', '广宁', '右屯', '山海关'],
      regimeIds: ['ming', 'qing'],
      topics: ['广宁之战', '辽西防线', '明金战争']
    },
    detail: details([
      step('天启二年正月', '后金军西渡辽河', '后金军向辽河以西推进。明军经略熊廷弼主张整顿守备、控制关隘，巡抚王化贞则掌握广宁主力并倚重蒙古部众和进攻计划，两人的军队分别驻右屯、广宁等处。'),
      step('西平堡交战', '王化贞发兵救援', '后金军进攻西平堡，守将罗一贯据堡抵抗。王化贞听从孙得功等建议，调广宁兵出援；刘渠、祁秉忠率军在外围迎战，明军部署在行进中被后金军冲击。'),
      step('战线崩溃', '孙得功倒戈，刘渠等战死', '孙得功临阵转向后金，明军阵势随即混乱。刘渠、祁秉忠等在交战中战死，溃兵向广宁撤退；城内得到败报后，王化贞没有组织持续守城。'),
      step('弃守广宁', '王化贞、熊廷弼撤入山海关', '王化贞离开广宁西走，与驻右屯的熊廷弼会合。两人带领军民继续向山海关撤退，广宁、义州等辽西城堡相继失守，明廷随后逮问二人。')
    ], [
      source('《明史》卷二百五十九·熊廷弼王化贞传', 'https://zh.wikisource.org/zh-hans/明史/卷259'),
      source('《明通鉴》卷八十二', 'https://zh.wikisource.org/zh/明通鑑/卷082')
    ])
  },
  'ming-1642-songjin': {
    event: {
      date: '明崇祯十四年至十五年、清崇德六年至七年（1641—1642年）',
      temporal: { start: { year: 1641, month: null, day: null, leapMonth: null }, end: { year: 1642, month: null, day: null, leapMonth: null }, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      year: 1641,
      title: '松锦之战',
      summary: '1641年，洪承畴率明军援救被围的锦州，主力集结松山、杏山一线。皇太极率军切断粮道和退路，明军突围时溃散；1642年二月，松山内应开城，洪承畴等被俘。三月，锦州守将祖大寿率部出降，塔山、杏山随后被清军攻取或接收。',
      people: ['洪承畴', '皇太极', '祖大寿', '夏承德', '曹变蛟', '邱民仰'],
      places: ['锦州', '松山', '杏山', '塔山'],
      regimeIds: ['ming', 'qing'],
      topics: ['松锦之战', '锦州之围', '明清战争']
    },
    detail: details([
      step('崇祯十四年', '洪承畴率军援锦州', '锦州被清军长期包围后，洪承畴统率各镇援军向松山、杏山推进。明军在宁远与锦州之间集结，试图打通锦州粮道，兵力和辎重集中在狭窄战线上。'),
      step('同年秋', '清军切断粮道与退路', '皇太极到达前线后命军队在松山、杏山之间掘壕设营，切断明军粮道和向宁远撤退的道路。明军粮食不足，诸将夜间分路突围，队伍在清军追击下溃散。'),
      step('崇祯十五年二月', '松山城破，洪承畴被俘', '洪承畴、邱民仰、曹变蛟等退守松山。副将夏承德与清军约定内应，清军夜间以云梯入城，洪承畴等被俘；邱民仰、曹变蛟、王廷臣随后被杀。'),
      step('同年三月至四月', '锦州、塔山和杏山相继失守', '清军把祖大名等放回锦州传递消息，锦州守将祖大寿率七千余人出降。清军随后攻取塔山、杏山并毁去部分城防，松山至锦州的明军据点被清除。')
    ], [
      source('《明史》卷二十四·庄烈帝纪二', 'https://zh.wikisource.org/zh-hans/明史/卷024'),
      source('《清史稿》卷三·太宗纪二', 'https://zh.wikisource.org/zh-hans/清史稿/卷3')
    ])
  },
  'ming-1648-李成栋叛清复明': {
    event: {
      date: '南明永历二年、清顺治五年（1648年）四月至八月',
      title: '李成栋在广东归附永历政权',
      summary: '1648年春，清广东提督李成栋与李元胤、袁彭年等商议转向永历政权。四月，他在广州改用明朝衣冠和永历年号，控制总督佟养甲，并派洪天擢等赴南宁上表，献出广东军队、钱粮、户籍和土地。永历帝随后封赏李成栋，八月移驻肇庆。',
      people: ['李成栋', '李元胤', '袁彭年', '佟养甲', '永历帝', '洪天擢'],
      places: ['广州', '南宁', '肇庆', '广东'],
      regimeIds: ['ming', 'qing'],
      topics: ['南明', '广东反正', '永历政权']
    },
    detail: details([
      step('永历二年春', '李成栋等商议转向永历政权', '江西金声桓反正的消息传到广东后，李元胤、袁彭年等继续劝说李成栋。李成栋掌握广东驻军，并保存此前取得的两广总督印，随后在广州部署改变旗号。'),
      step('同年四月', '广州改用永历年号', '李成栋令所部集结，改换明朝衣冠，悬挂永历年号告示；总督佟养甲被迫随同。李成栋控制广东军政机构，并以所存总督印发布章奏和文移。'),
      step('四月至六月', '派员上表献出广东', '李成栋派洪天擢、潘曾纬、李绮等赴永历帝行在，上表称臣，申报把广东、广西所辖兵马、钱粮、户籍和土地归于永历政权，并请求永历帝移驻肇庆。'),
      step('同年八月', '永历帝移驻肇庆', '永历政权封李成栋为惠国公，仍使其掌管广东军政。永历帝由广西经梧州前往肇庆，李成栋率官员迎接，广东成为永历政权当时直接控制的主要区域之一。')
    ], [
      source('《永历实录》', 'https://zh.wikisource.org/wiki/永曆實錄'),
      source('《明季南略》卷十三', 'https://zh.wikisource.org/zh/明季南略/卷13'),
      source('《三湘从事录》', 'https://zh.wikisource.org/zh-hans/三湘從事錄')
    ])
  }
};

const WUYUE_NARRATIVES = [
  '975年宋军攻灭南唐后，吴越北、西、南三面的主要地区都由宋朝控制。钱俶此前曾出兵配合宋军攻南唐，战后仍以吴越王名义治理两浙，同时继续向宋廷奉表、入贡。宋朝取得长江下游后，可以从陆路和江海方向直接进入吴越辖区；杭州朝廷需要处理军队去留、州县户籍和钱氏宗族安排，双方往来转向有关政权归属的具体交涉。宋廷此时已接收金陵及江南州县，吴越使者往返开封时经过的主要区域也多在宋朝控制下，钱俶能够调动的外部援助和缓冲地带继续缩小。',
  '钱氏自钱镠以来多次接受中原王朝册封，以奉正朔、遣使入贡换取对两浙的实际治理。宋朝建立后，钱俶继续接受宋廷封号，使用宋朝年号，并在宋灭南唐时按诏出兵。吴越官府、将领和州县仍由钱氏统属，但对外文书已把宋帝置于君主位置；这种既有君臣名分使978年的州县交接可以通过入朝、上表和诏命办理，不必另行建立外交关系。钱俶每次受封、入贡和奉诏出兵都会形成宋廷可核验的文书关系，吴越官员也熟悉中原王朝的册命程序，纳土时沿用了这些既有渠道。',
  '978年春，钱俶率宗族和随从离开杭州赴开封入朝。到达后，他向宋太宗进献方物，并在宋廷停留。钱俶离开本国都城后，两浙的重大军政决定不能再由其在杭州独立作出；宋廷则可直接询问州县、军队、户籍和仓储情况。吴越群臣对钱俶能否返回杭州存有疑虑，纳土表就是在这次入朝期间递交。入朝队伍还承担传递表章、印信和地方册籍信息的职责，杭州方面则等待钱俶和宋廷的新命令，州县官员没有另立新的吴越国主，仍按钱俶入朝前的官署维持日常事务。',
  '太平兴国三年五月，钱俶在开封上表，献出吴越所辖十三州、一军、八十六县，以及户籍、军队和土地。宋太宗接受纳土，撤销吴越国主独立统辖两浙的权力。表章逐项列出可由官府接收的州县、军队和版籍；钱俶本人继续留在宋境，没有返回杭州恢复原来的宫廷和官署。州县数量和军政册籍使宋廷能够逐地核对交接范围，杭州、越州等原吴越核心地区均列入接收对象，钱氏发出的旧政令不再作为独立政权命令继续施行，相关印信也随交接失去原有权限。',
  '纳土表获准后，宋廷向杭州及两浙州县派遣官员，接收文书、户籍、仓库和军队。原吴越地方机构按宋朝州县体系调整，州刺史、县令和财赋转运关系改由宋廷任命、节制。交接依赖钱俶及旧官吏提供册籍和执行命令，杭州没有发生持续围城；军政接收仍包括解除旧有统属、清点人口钱粮和重新配置官员等实际步骤。原由吴越王府节制的州县收到宋廷诏令后，需要移交印信、兵籍和仓储数目，地方官员是否留任也改由宋廷逐级决定，奏报渠道随之改接开封。',
  '钱俶纳土后，宋廷保留其爵位并安排居处，对钱氏宗族、子弟和部分吴越旧臣分别授官。钱俶不再拥有两浙州县的行政和军事命令权，但钱氏成员仍可在宋朝官僚和贵族体系内任职。吴越旧将、官吏的去留由宋廷重新确认，原来围绕吴越王府形成的政治关系因此被分散到中央和各州县。钱俶及随行宗族留在宋廷控制地区，受封、俸禄和居所均由宋廷安排；杭州地方军政人员则按新的州县隶属接受任免和调动，钱氏家兵也不再构成独立军队。',
  '978年以后，杭州和两浙各州的户籍、赋税、仓储与军队编入宋朝制度。地方上缴财赋改由宋廷设置的州县和转运体系办理，原吴越控制的钱塘江口、沿海港口及相关水运线路也归宋朝官府节制。钱俶纳土当天完成的是政权和版籍交付，官员更替、军队整编、税收与运输制度接轨则在随后一段时间按州县分别执行。两浙不再以吴越国名对外遣使或单独发布军政命令，各州县的奏报、赋税和兵籍改按宋朝中央与路级管理关系传递，地方公文统一使用宋朝官署名义。'
];

function projectStory(event) {
  const projection = {
    id: event.id, year: event.year, date: event.date, temporal: event.temporal,
    afterEventIds: event.afterEventIds, title: event.title, summary: event.summary,
    people: event.people, places: event.places, topics: event.topics,
    sourceCount: event.sourceCount, major: event.major, kind: event.kind
  };
  if (event.kind === 'process') projection.processCount = event.processCount;
  if (event.regimeIds) projection.regimeIds = event.regimeIds;
  return projection;
}

const manifestFile = path.join(DATA_ROOT, 'manifest.json');
const manifest = await readJson(manifestFile);
const decisions = await readJson(path.join(SITE_ROOT, 'scripts', 'event-identity-decisions.json'));
const shards = new Map();
for (const dynasty of manifest.dynasties) {
  const root = path.join(DATA_ROOT, dynasty.id);
  const [events, eventDetails, processes, people] = await Promise.all([
    readJson(path.join(root, 'events.json')),
    readJson(path.join(root, 'details.json')),
    readJson(path.join(root, 'processes.json')),
    readJson(path.join(root, 'people.json'))
  ]);
  shards.set(dynasty.id, { root, events, details: eventDetails, processes, people });
}

const redirect = new Map(decisions.sameOccurrence.map((decision) => [decision.removedId, decision.canonicalId]));
const locate = (eventId) => {
  for (const [dynastyId, shard] of shards) {
    const event = shard.events.find((candidate) => candidate.id === eventId);
    if (event) return { dynastyId, shard, event };
  }
  return null;
};

for (const decision of decisions.sameOccurrence) {
  const canonical = locate(decision.canonicalId);
  if (!canonical) throw new Error(`权威事件不存在：${decision.canonicalId}`);
  const removed = locate(decision.removedId);
  if (!removed) continue;
  canonical.event.people = unique([...canonical.event.people, ...removed.event.people]);
  canonical.event.places = unique([...canonical.event.places, ...removed.event.places]);
  canonical.event.topics = unique([...canonical.event.topics, ...removed.event.topics]);
  if (canonical.dynastyId !== removed.dynastyId) {
    canonical.event.regimeIds = unique([...(canonical.event.regimeIds || []), canonical.dynastyId, removed.dynastyId]);
  }
  const canonicalDetail = canonical.shard.details[canonical.event.id];
  const removedDetail = removed.shard.details[removed.event.id];
  if (canonicalDetail && removedDetail) {
    const evidence = new Map((canonicalDetail.evidence || []).map((entry) => [entry.url, entry]));
    for (const entry of removedDetail.evidence || []) if (!evidence.has(entry.url)) evidence.set(entry.url, entry);
    canonicalDetail.evidence = [...evidence.values()];
  }
  removed.shard.events = removed.shard.events.filter((event) => event.id !== decision.removedId);
  delete removed.shard.details[decision.removedId];
  delete removed.shard.processes[decision.removedId];
}

for (const [eventId, correction] of Object.entries(CONTENT)) {
  const located = locate(eventId);
  if (!located) throw new Error(`待修复事件不存在：${eventId}`);
  Object.assign(located.event, correction.event);
  located.shard.details[eventId] = { id: eventId, ...correction.detail };
  located.event.sourceCount = sourceWorkCount(located.shard.details[eventId]);
}

const wuyue = locate('five-dynasties-0978-wuyue');
const wuyueProcess = wuyue?.shard.processes['five-dynasties-0978-wuyue'];
if (!wuyueProcess || wuyueProcess.subevents.length !== WUYUE_NARRATIVES.length) throw new Error('钱俶纳土过程结构不符合预期');
wuyueProcess.title = '钱俶纳土：吴越并入宋朝';
wuyueProcess.overview = '宋灭南唐后，钱俶赴开封入朝，于978年五月上表献出两浙州县、军队和户籍；宋廷接受纳土，随后接收地方官署并安置钱氏宗族。';
wuyueProcess.subevents.forEach((subevent, index) => { subevent.narrative = WUYUE_NARRATIVES[index]; });
wuyue.event.processCount = wuyueProcess.subevents.length;

const allEvents = () => [...shards.values()].flatMap((shard) => shard.events);
for (const event of allEvents()) {
  event.afterEventIds = unique((event.afterEventIds || []).map((id) => redirect.get(id) || id).filter((id) => id !== event.id));
}
const eventById = new Map(allEvents().map((event) => [event.id, event]));

function synchronizeStories(people) {
  for (const record of Object.values(people)) {
    const story = new Map();
    for (const item of record.story || []) {
      const oldId = typeof item === 'string' ? item : item.id;
      const eventId = redirect.get(oldId) || oldId;
      const event = eventById.get(eventId);
      if (event) story.set(eventId, projectStory(event));
    }
    record.story = [...story.values()].sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
  }
}

let eventCount = 0;
let subEventCount = 0;
let dynastyPersonCount = 0;
for (const dynasty of manifest.dynasties) {
  const shard = shards.get(dynasty.id);
  synchronizeStories(shard.people);
  for (const event of shard.events) {
    const detail = shard.details[event.id];
    if (detail) event.sourceCount = sourceWorkCount(detail);
  }
  dynasty.counts = {
    events: shard.events.length,
    details: Object.keys(shard.details).length,
    processes: Object.keys(shard.processes).length,
    people: Object.keys(shard.people).length
  };
  eventCount += shard.events.length;
  subEventCount += Object.values(shard.processes).reduce((sum, process) => sum + (process.subevents?.length || 0), 0);
  dynastyPersonCount += Object.keys(shard.people).length;
  await Promise.all([
    writeJson(path.join(shard.root, 'events.json'), shard.events),
    writeJson(path.join(shard.root, 'details.json'), shard.details),
    writeJson(path.join(shard.root, 'processes.json'), shard.processes),
    writeJson(path.join(shard.root, 'people.json'), shard.people)
  ]);
}

const sharedPeopleFile = path.join(DATA_ROOT, 'shared', 'people.json');
const sharedPeople = await readJson(sharedPeopleFile);
synchronizeStories(sharedPeople);
await writeJson(sharedPeopleFile, sharedPeople);

manifest.version = VERSION;
manifest.eventCount = eventCount;
manifest.subEventCount = subEventCount;
manifest.personCount = dynastyPersonCount + Object.keys(sharedPeople).length;
await writeJson(manifestFile, manifest);

const packageFile = path.join(SITE_ROOT, 'package.json');
const packageJson = await readJson(packageFile);
packageJson.version = VERSION;
await writeJson(packageFile, packageJson);

const indexFile = path.join(SITE_ROOT, 'index.html');
const indexHtml = await readFile(indexFile, 'utf8');
await writeFile(indexFile, indexHtml.replace(/<span class="version" id="version">[^<]+<\/span>/, `<span class="version" id="version">${VERSION}</span>`));

console.log(`event identity reconciliation complete: ${eventCount} events, ${subEventCount} subevents, version ${VERSION}`);
