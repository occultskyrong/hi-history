import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = path.join(siteRoot, 'data', 'dynasties');
const liaoRoot = path.join(dataRoot, 'liao');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
const source = (title, url) => ({ title, url });
const liao = (volume, label) => source(`《辽史》卷${volume}·${label}`, `https://zh.wikisource.org/zh-hans/遼史/卷${volume}`);
const song = (volume, label) => source(`《宋史》卷${volume}·${label}`, `https://zh.wikisource.org/zh-hans/宋史/卷${String(volume).padStart(3, '0')}`);
const tongjian = (volume) => source(`《资治通鉴》卷${volume}`, `https://zh.wikisource.org/zh-hans/資治通鑑/卷${volume}`);
const jin = (volume, label) => source(`《金史》卷${volume}·${label}`, `https://zh.wikisource.org/zh-hans/金史/卷${volume}`);
const steps = (values) => values.map(([marker, title, text]) => ({ marker, title, text }));
const eventTime = (year) => ({ start: { year, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'confirmed' });
const sourceCount = (items) => new Set(items.map((item) => item.title.match(/《[^》]+》/u)?.[0]).filter(Boolean)).size;
const projectStory = (event) => {
  const story = { id: event.id, year: event.year, date: event.date, temporal: event.temporal, afterEventIds: event.afterEventIds, title: event.title, summary: event.summary, people: event.people, places: event.places, topics: event.topics, sourceCount: event.sourceCount, major: event.major, kind: event.kind };
  if (event.kind === 'process') story.processCount = event.processCount;
  if (event.regimeIds) story.regimeIds = event.regimeIds;
  return story;
};

const [events, details, people, manifest, decisions] = await Promise.all([
  readJson(path.join(liaoRoot, 'events.json')),
  readJson(path.join(liaoRoot, 'details.json')),
  readJson(path.join(liaoRoot, 'people.json')),
  readJson(path.join(dataRoot, 'manifest.json')),
  readJson(path.join(siteRoot, 'scripts', 'event-identity-decisions.json'))
]);
const byId = new Map(events.map((event) => [event.id, event]));
const amend = (id, patch) => {
  const event = byId.get(id);
  if (event) Object.assign(event, patch);
};
const setDetail = (id, chronology, evidence, disputes = []) => { details[id] = { id, chronology: steps(chronology), evidence, disputes }; };

// A source only assigns the first large-script record to 920.  The two earlier
// records are therefore merged rather than being left under invented 916/917 dates.
amend('liao-0920-khitan-law', {
  date: '神册五年（920）',
  title: '契丹始制大字',
  summary: '920年神册五年春正月，辽太祖朝始制契丹大字；九月大字完成，辽廷下诏颁行。现存史料将这一年所成的大字与后来另行创制的小字分别记载。',
  people: ['耶律阿保机'],
  places: [],
  topics: ['契丹文字', '文书制度'],
  sourceCount: 2
});
setDetail('liao-0920-khitan-law', [
  ['神册五年春正月', '始制契丹大字', '《辽史》记神册五年春正月乙丑“始制契丹大字”，将制字行动系于920年。'],
  ['同年九月', '大字完成并颁行', '同卷九月壬寅条记“大字成，诏颁行之”；制成与颁行均发生在神册五年。']
], [liao(2, '太祖下'), source('《钦定续通志》卷四百十七·辽国建置与契丹大字', 'https://zh.wikisource.org/zh-hans/欽定續通志_(四庫全書本)/卷417')]);

amend('liao-928-khitan-move', {
  date: '天显三年（928）', title: '辽太宗升东平郡为南京辽阳府',
  summary: '928年，辽太宗在辽阳故城一带升东平郡为南京，府名辽阳。辽廷以东丹旧地和渤海降附人口为基础设置官署；南京辽阳府后来成为辽朝东京道的核心城市之一。',
  people: ['辽太宗耶律德光'], places: ['东平郡', '辽阳'], topics: ['城市建置', '渤海遗民', '东京道']
});
setDetail('liao-928-khitan-move', [
  ['天显三年（928）', '东平郡升为南京', '辽廷在辽阳故城一带升东平郡为南京，府名辽阳；该地的城址和官署成为处理辽东事务的据点。'],
  ['东丹旧地', '渤海人口与州县被重新编置', '渤海灭亡后，辽廷在辽东和东丹旧地设置州郡、安置部众；迁入人口与旧有城邑被纳入南京所辖。'],
  ['其后', '南京改称东京辽阳府', '辽代五京制度逐步形成后，南京辽阳府改称东京辽阳府，仍统辖辽东地区的府州。']
], [liao(38, '地理志二'), jin(24, '地理志上')]);

amend('liao-951-yelu-shizong-accession', {
  year: 947, date: '天禄元年（947）', temporal: eventTime(947),
  summary: '947年，辽太宗耶律德光北返途中去世，耶律安抟等在军中拥立耶律阮为帝。述律后另立李胡，双方争夺上京与北返军队；火神淀会盟后李胡交出部众，耶律阮取得帝位承认。',
  sourceCount: 2
});
setDetail('liao-951-yelu-shizong-accession', [
  ['947年春', '北返军中拥立耶律阮', '辽太宗去世后，耶律安抟等在北返军中推举耶律阮即位，耶律阮以天禄为年号。'],
  ['上京方面', '述律后另立李胡', '述律后在上京支持李胡争位；两方分别控制部分宫帐、宗室和军队，北返军与上京之间形成对峙。'],
  ['火神淀会盟', '李胡交出部众', '经耶律屋质等调停，李胡交出所部，述律后被迁置；耶律阮取得上京方面的承认。']
], [liao(4, '太宗下')]);

amend('liao-952-yelu-shizong-campaign', {
  year: 951, date: '天禄五年（951）', temporal: eventTime(951),
  summary: '951年，后汉郭威称帝建后周，北汉刘崇向辽求援并请求册封。辽世宗耶律阮在秋季亲率南伐军至归化州祥古山；行营中察割发动政变，世宗被杀，南伐因此中断。',
  sourceCount: 2
});
setDetail('liao-952-yelu-shizong-campaign', [
  ['天禄五年春夏', '后周建立，北汉向辽求援', '郭威建立后周后，北汉刘崇遣使向辽请求援助与册封；辽廷遣使册刘崇为大汉神武皇帝。'],
  ['同年九月', '世宗亲率军南伐', '耶律阮自将南伐军南下，至归化州祥古山，在行宫祭让国皇帝，军队驻营待进。'],
  ['行营夜变', '察割杀害世宗', '群臣饮酒后，察割在行营发动政变，耶律阮遇害；南伐军失去统帅，军事行动随即中断。']
], [liao(5, '世宗纪'), tongjian(280)]);

amend('liao-1031-xingzong-rule', {
  date: '景福元年（1031）',
  summary: '1031年，辽圣宗去世，皇太子耶律宗真即位，是为辽兴宗，改元景福。萧耨斤临朝并与皇后萧菩萨哥一系发生冲突；1032年兴宗改元重熙，随后开始亲政。',
  people: ['辽兴宗耶律宗真', '萧耨斤', '萧菩萨哥'], places: ['上京临潢府'], topics: ['皇位继承', '宫廷政治'], sourceCount: 2
});
setDetail('liao-1031-xingzong-rule', [
  ['景福元年（1031）', '耶律宗真即位', '辽圣宗去世后，皇太子耶律宗真即帝位，是为辽兴宗，改元景福。'],
  ['即位初年', '萧耨斤临朝', '兴宗生母萧耨斤掌握宫廷政务，皇后萧菩萨哥及其亲属与其发生冲突，朝廷出现任免和处置。'],
  ['重熙元年（1032）', '兴宗改元重熙', '兴宗次年改元重熙；此后逐步亲政，朝廷继续处理与宋、西夏和高丽的使节、边务。']
], [liao(18, '兴宗一'), song(9, '仁宗一')]);

amend('liao-1112-tianzuo-rule', {
  date: '天庆二年（1112）', title: '天祚帝混同江头鱼宴与阿骨打拒舞',
  summary: '1112年，辽天祚帝在混同江举行头鱼宴，召千里内女真首领参加。完颜阿骨打被命起舞而辞不从；天祚帝曾欲杀之，萧奉先劝止。此后阿骨打回部整合邻近女真部众。',
  people: ['辽天祚帝耶律延禧', '完颜阿骨打', '萧奉先'], places: ['混同江'], topics: ['女真', '辽金关系', '头鱼宴'], sourceCount: 2
});
setDetail('liao-1112-tianzuo-rule', [
  ['天庆二年春', '天祚帝至混同江钓鱼', '辽廷依旧例召千里内女真首领到行在，举行头鱼宴并命诸首领依次歌舞。'],
  ['宴席中', '阿骨打辞不奉舞', '轮到阿骨打时，他站立直视，以不能为辞；天祚帝多次命令，阿骨打仍未起舞。'],
  ['宴后', '萧奉先劝止杀阿骨打', '天祚帝欲以阿骨打跋扈为由杀之，萧奉先称其无大过而劝止；阿骨打返回本部后开始加紧聚众。']
], [liao(27, '天祚帝一'), source('《三朝北盟会编》四库全书本卷三·女真与辽末', 'https://zh.wikisource.org/zh-hans/三朝北盟會編_(四庫全書本)/卷003')]);

amend('liao-1112-yelu-tianzuo-accession', {
  year: 1101, date: '乾统元年（1101）', temporal: eventTime(1101),
  summary: '1101年，辽道宗去世，皇孙耶律延禧即位，是为辽天祚帝，改元乾统。朝廷继续以北南枢密、节度使处理五京和东北边务；1111年改元天庆，女真事务随后成为边政要务。',
  people: ['辽天祚帝耶律延禧'], places: ['上京临潢府'], topics: ['皇位继承', '辽末政治', '东北边务'], sourceCount: 2
});
setDetail('liao-1112-yelu-tianzuo-accession', [
  ['乾统元年（1101）', '耶律延禧即位', '辽道宗去世后，皇孙耶律延禧即帝位，是为天祚帝，改元乾统。'],
  ['乾统年间', '中枢与边将继续分掌事务', '天祚帝任命枢密、节度等官员处理上京、南京和东北边务，女真各部的贡纳、使节和军务由边将经办。'],
  ['天庆元年（1111）', '改元天庆', '天祚帝改元天庆；东北边境的女真部众与辽廷往来、冲突的记载逐渐增多。']
], [liao(27, '天祚帝一'), song(20, '徽宗三')]);

const summaryUpdates = {
  'liao-0918-shangjing': '918年，耶律阿保机在临潢一带营建皇都。宫城、皇城与附属州县逐步形成，上京承担朝会、祭祀和宫帐事务；辽代五京制度形成后，上京临潢府仍是北方政治礼仪中心。',
  'liao-0926-balhae': '926年，耶律阿保机东征渤海，攻取扶余城后围困上京龙泉府，渤海王大諲譔出降。辽廷在旧地置东丹国，命耶律倍居守；阿保机返军途中病逝。',
  'liao-0936-sixteen-prefectures': '936年，石敬瑭反后唐并向契丹求援。耶律德光率军南下，后唐援军败退，石敬瑭建立后晋；后晋按约将幽、蓟等燕云十六州交给契丹，并继续输送岁贡。',
  'liao-938-sixteen-prefecture': '938年，后晋把幽、蓟、瀛、莫等燕云十六州交与契丹。辽廷接收州县、户口和军政设施，升幽州为南京析津府并设置南京道官属，燕云地区由辽朝直接管辖。',
  'liao-0947-north-retreat': '947年，辽军在开封及中原州县征发粮畜，引起节度使和地方军民反抗。耶律德光离开开封北返，途中在栾城一带病逝；辽军撤出中原腹地，后晋旧地转入新的割据与后汉控制。',
  'liao-947-liao-rule-china': '947年，耶律德光进入开封后改国号为大辽、改元大同，任命官员接管部分后晋州县。辽军征发与各地离叛并起，耶律德光在春季决定北返，未能在中原建立稳定的常设统治。',
  'liao-959-muzong-death': '959年，辽穆宗在黑山一带行宫驻跸，近侍小哥、盥人花哥等夜间发动袭击，穆宗被杀。行宫卫从与宗室随后推举耶律贤即帝位，是为辽景宗，改元保宁。',
  'liao-969-jingzong-rule': '969年，辽景宗耶律贤即位后任用耶律屋质、郭袭等处理朝政，北南枢密、宫帐与汉官系统继续分掌军政。景宗后期，皇后萧绰参与宫廷决策，为圣宗年幼即位后的摄政奠定人事条件。',
  'liao-0979-gaoliang': '979年，宋太宗灭北汉后进攻幽州。辽军在高梁河一带会师反击，宋军攻城不克而南撤，宋太宗在撤退中受伤；辽朝继续控制南京道及燕云核心地区。',
  'liao-1004-chanyuan': '1004年，辽圣宗与萧太后率军南下至澶州北岸，宋真宗到澶州行营督军。双方经曹利用等人交涉，约定维持旧界，宋每年给辽银十万两、绢二十万匹，随后各自撤军。',
  'liao-1042-yelu-xingzong-zengbi': '1042年，辽兴宗借宋夏战事向宋廷提出增币要求。富弼北使与辽廷交涉，宋辽议定在澶渊旧约外每年增银十万两、绢十万匹；双方仍按旧界驻守并保持使节往来。',
  'liao-1055-yelu-daozong-accession': '1055年，辽兴宗去世，耶律洪基即帝位，是为辽道宗，改元清宁。中枢的北南枢密、宰相和宫帐官员继续分掌事务，辽廷同时处理宋、高丽、西夏使节及边境军政。',
  'liao-1114-aguda': '1114年，完颜阿骨打在涞流水誓师后起兵反辽，攻取宁江州，并在出河店等地击败辽军。辽廷调集东北路军队应战，女真部众和辽东州县相继转向阿骨打。',
  'liao-1115-jin-attack': '1115年，完颜阿骨打建金后继续进攻辽朝。金军在出河店击败辽军主力，并向辽东州县推进；天祚帝更换统军将领、调发诸军，辽金战争由边部冲突扩大为持续作战。',
  'liao-1122-nanjing-fall': '1122年，金军逼近辽南京，天祚帝离开燕京西走。南京群臣拥立耶律淳为帝，形成北辽；金军随后控制南京及周边州县，辽朝在燕云的常设军政机构被破坏。'
};
for (const [id, summary] of Object.entries(summaryUpdates)) amend(id, { summary });

const detailUpdates = {
  'liao-0916-founding': [
    ['神册元年（916）', '阿保机在龙化州称帝', '耶律阿保机在龙化州称皇帝，建元神册，改用皇帝礼仪与年号。'],
    ['建国初期', '设置宫帐与官属', '朝廷围绕皇帝宫帐设置近侍、军政官属；契丹部众仍以部族编制承担征发和军役。'],
    ['统治区域扩大后', '汉地州县另设官员', '辽廷在所控制的汉地州县任命官员，处理户籍、赋役与城防，与部族事务并行。']
  ],
  'liao-0926-balhae': [
    ['926年正月', '契丹军攻取扶余城', '阿保机率军东征渤海，先攻扶余城，继而向渤海都城忽汗城推进。'],
    ['围城期间', '大諲譔出降', '渤海王大諲譔在都城受围后出降，契丹军接收王都、宫室与州县。'],
    ['战后', '设东丹国并任命耶律倍', '辽廷以渤海旧地设东丹国，命皇太子耶律倍居守；阿保机返军途中病逝。']
  ],
  'liao-0936-sixteen-prefectures': [
    ['936年夏', '石敬瑭遣使向契丹求援', '石敬瑭在太原起兵反后唐，遣使向耶律德光请兵，并以割地、称臣等条件求援。'],
    ['同年秋', '契丹军援太原并击退后唐军', '耶律德光率军南下，后唐军在太原周边失利；石敬瑭得以在晋阳即帝位，建立后晋。'],
    ['交接阶段', '燕云十六州转入契丹管辖', '后晋依约将幽、蓟、瀛、莫等州交与契丹，辽廷开始设置南京道和州府官属。']
  ],
  'liao-0947-kaifeng': [
    ['946年末', '后晋出帝被俘', '辽军攻破后晋防线，石重贵出降，后晋的中央政权失去君主和主力军队。'],
    ['947年正月', '耶律德光进入开封', '耶律德光率军进入开封，接受后晋官员朝见，城中官署转由辽廷派员处置。'],
    ['开封期间', '改国号与年号', '耶律德光改国号为大辽、改元大同，并在京城任命官员；随后中原各地陆续出现离叛。']
  ],
  'liao-0947-north-retreat': [
    ['大同元年春', '中原州镇相继离叛', '辽军在中原征取粮畜，节度使和地方军民相继拒绝调遣，开封以外的州县难以稳定接收。'],
    ['947年春', '耶律德光离开开封北返', '耶律德光率主力离开开封向北行进，辽廷未在中原保留足以统辖诸镇的常设军队。'],
    ['北返途中', '太宗病逝于栾城一带', '耶律德光在栾城一带病逝，北返军随即拥立耶律阮；中原各地转入后汉等政权的争夺。']
  ],
  'liao-0979-gaoliang': [
    ['太平兴国四年', '宋军围攻幽州', '宋太宗灭北汉后率军北进，围攻幽州；守军据城拒守，宋军未能迅速攻破。'],
    ['高梁河一带', '辽军援军会师反击', '辽景宗遣军救援，辽军在高梁河附近与宋军交战，宋军攻城部署被打乱。'],
    ['宋军南撤', '幽州守军解除围困', '宋太宗率军南撤，辽军继续控制幽州及燕云主要城镇，双方边境回到对峙状态。']
  ],
  'liao-1055-yelu-daozong-accession': [
    ['清宁元年（1055）', '兴宗去世，道宗即位', '辽兴宗去世后，耶律洪基即皇帝位，改元清宁，朝廷举行即位与丧葬相关礼仪。'],
    ['中枢任官', '北南枢密与宰相分掌事务', '道宗继续任命北南枢密、宰相及宫帐官员，处理京道、军队和使节往来。'],
    ['即位后', '宋、高丽、西夏使节入朝', '辽廷接待邻国使节并处理册封、贡赐与边境事务，新君继承既有的对外关系与行政体系。']
  ],
  'liao-1114-aguda': [
    ['天庆四年', '阿骨打聚众起兵', '完颜阿骨打聚集女真部众，在涞流水誓师后向辽军据点进攻。'],
    ['宁江州方向', '女真军攻取据点', '阿骨打军攻取宁江州并缴获军械、马匹，辽廷在东北的地方军队未能阻止其推进。'],
    ['出河店战后', '辽军失利，女真部众归附', '辽军主力在出河店等地失利，辽东部分州县和女真部众转向阿骨打，辽廷开始集中调兵。']
  ]
};
for (const [id, value] of Object.entries(detailUpdates)) {
  if (details[id]) setDetail(id, value, details[id].evidence, details[id].disputes || []);
}

// Every replacement below was checked against the target page's own volume
// heading and the dated entry.  Do not use a nearby reign volume as a proxy.
const verifiedEvidence = {
  'liao-0916-founding': [liao(1, '太祖上')],
  'liao-0918-shangjing': [liao(1, '太祖上')],
  'liao-0920-khitan-law': [liao(2, '太祖下'), source('《钦定续通志》卷四百十七·列传', 'https://zh.wikisource.org/zh-hans/欽定續通志_(四庫全書本)/卷417')],
  'liao-0926-balhae': [liao(2, '太祖下')],
  'liao-0936-sixteen-prefectures': [liao(3, '太宗上')],
  'liao-938-sixteen-prefecture': [liao(4, '太宗下')],
  'liao-938-yelu-deguang-yanjing': [liao(4, '太宗下')],
  'liao-0947-north-retreat': [liao(4, '太宗下')],
  'liao-947-liao-rule-china': [liao(4, '太宗下')],
  'liao-951-yelu-shizong-accession': [liao(5, '世宗')],
  'liao-952-yelu-shizong-campaign': [liao(5, '世宗')],
  'liao-959-muzong-death': [liao(7, '穆宗下')],
  'liao-969-jingzong-rule': [liao(8, '景宗上')],
  'liao-0979-gaoliang': [liao(9, '景宗下')],
  'liao-0986-yongxi-northern-expedition': [liao(11, '圣宗二')],
  'liao-1004-chanyuan': [liao(14, '圣宗五')],
  'liao-1031-xingzong-rule': [liao(18, '兴宗一')],
  'liao-1042-yelu-xingzong-zengbi': [liao(19, '兴宗二')],
  'liao-1055-yelu-daozong-accession': [liao(21, '道宗一')],
  'liao-1075-yelu-daozong-empress-frame': [liao(71, '后妃'), source('《焚椒录》', 'https://zh.wikisource.org/zh-hans/焚椒錄')],
  'liao-1112-tianzuo-rule': [liao(27, '天祚帝一')],
  'liao-1112-yelu-tianzuo-accession': [liao(27, '天祚帝一')],
  'liao-1115-jin-attack': [liao(27, '天祚帝一')],
  'liao-1122-nanjing-fall': [liao(30, '天祚帝四')],
  'liao-1125-fall': [liao(30, '天祚帝四')]
};
for (const [id, evidence] of Object.entries(verifiedEvidence)) {
  if (details[id]) details[id].evidence = evidence;
}

const removals = new Set([
  'liao-916-yelu-abaoji-writing', 'liao-0917-khitan-writing', 'liao-952-muzong-rule',
  'liao-1055-daozong-rule', 'liao-1077-yixin-power', 'liao-1042-qingli',
  'liao-0947-kaifeng', 'liao-947-yelu-deguang-kaifeng',
  'liao-1004-chanzhou-war-peace', 'liao-1114-ningjiangzhou-uprising',
  'liao-0951-huoshendian-night-coup', 'liao-986-yelu-shengzong-campaign-song',
  'liao-928-khitan-move'
]);
const relations = [
  ['liao-0920-khitan-law', 'liao-916-yelu-abaoji-writing', '两条都描述耶律阿保机命人创制契丹大字；《辽史》将该事系于天赞元年（920），故保留重锚后的920年记录。'],
  ['liao-0920-khitan-law', 'liao-0917-khitan-writing', '两条都描述同一次契丹大字创制；917年记录与《辽史》所系天赞元年不合，合并到920年权威记录。'],
  ['liao-0951-shizong-assassinated-muzong-accession', 'liao-952-muzong-rule', '后者的正文实际叙述耶律璟在世宗遇弑后即位，与951年火神淀夜变及穆宗入继属于同一继承事件，952年锚点错误。'],
  ['liao-1055-yelu-daozong-accession', 'liao-1055-daozong-rule', '两条均以1055年兴宗去世、耶律洪基即位为核心，前者保留了可定位的即位行动，后者只是同一事实的概括性重复。'],
  ['liao-1077-yixin-frames-heir', 'liao-1077-yixin-power', '两条均围绕1077年耶律乙辛控制枢密与近侍、构陷太子耶律濬的同一宫廷案件，保留事实链更完整的前者。'],
  ['liao-1042-yelu-xingzong-zengbi', 'liao-1042-qingli', '两条均描述1042年辽兴宗以增币要求施压、富弼交涉和宋辽议定新增岁币，保留定位更明确的重熙增币记录。']
  ,['five-dynasties-0947-khitan-kaifeng', 'liao-0947-kaifeng', '两条均记946年后晋出帝降辽、947年耶律德光入开封并接收后晋朝廷；时间、主体、行动对象和直接结果一致，保留五代十国分片记录。']
  ,['five-dynasties-0947-khitan-kaifeng', 'liao-947-yelu-deguang-kaifeng', '两条均记947年耶律德光灭后晋并进入开封；为同一发生的跨分片重复，保留五代十国分片记录。']
  ,['liao-1004-chanyuan', 'liao-1004-chanzhou-war-peace', '两条均记1004年辽军至澶州、宋辽议和并缔结盟书，核心行动及直接结果一致，保留澶渊之盟记录。']
  ,['jin-1114-ningjiangzhou', 'liao-1114-ningjiangzhou-uprising', '两条均记1114年完颜阿骨打攻取宁江州，主体、行动对象和城破结果一致，保留金分片记录。']
  ,['liao-0951-shizong-assassinated-muzong-accession', 'liao-0951-huoshendian-night-coup', '两条均记951年世宗在祥古山遇弑、察割伏诛与耶律璟即位，属于同一继承事件，保留标题和时间锚点更明确的记录。']
  ,['liao-0986-yongxi-northern-expedition', 'liao-986-yelu-shengzong-campaign-song', '两条均记986年宋军雍熙北伐及辽军反击，主体、战事和结果一致，保留宋辽双方行动链更完整的记录。']
  ,['liao-919-yelu-abaoji-conquer-xi', 'liao-928-khitan-move', '被删除记录将919年辽阳故城修筑与东平郡设置误锚为928年太宗升南京；其时间、主体和行动均无法成立，不保留为独立事件。']
  ,['liao-0926-balhae', 'tang-0926-balhae-sanguk', '两条均记926年耶律阿保机攻取扶余、围忽汗城并使大諲譔降服；以辽廷东征和东丹设置为核心，保留辽分片记录。']
];
for (const [canonicalId, removedId, reason] of relations) {
  if (!decisions.sameOccurrence.some((item) => item.removedId === removedId)) decisions.sameOccurrence.push({ canonicalId, removedId, reason });
}

const retained = events.filter((event) => !removals.has(event.id));
const retainedById = new Map(retained.map((event) => [event.id, event]));
for (const id of removals) delete details[id];
for (const event of retained) event.sourceCount = sourceCount(details[event.id].evidence || []);
for (const record of Object.values(people)) {
  const deduped = new Map();
  for (const item of record.story || []) {
    if (!removals.has(item.id) && retainedById.has(item.id)) deduped.set(item.id, projectStory(retainedById.get(item.id)));
  }
  record.story = [...deduped.values()].sort((left, right) => left.year - right.year || left.id.localeCompare(right.id, 'en'));
}

const liaoManifest = manifest.dynasties.find((item) => item.id === 'liao');
liaoManifest.counts.events = retained.length;
liaoManifest.counts.details = Object.keys(details).length;
manifest.eventCount = manifest.eventCount - events.length + retained.length;

await Promise.all([
  writeJson(path.join(liaoRoot, 'events.json'), retained),
  writeJson(path.join(liaoRoot, 'details.json'), details),
  writeJson(path.join(liaoRoot, 'people.json'), people),
  writeJson(path.join(dataRoot, 'manifest.json'), manifest),
  writeJson(path.join(siteRoot, 'scripts', 'event-identity-decisions.json'), decisions)
]);
console.log(JSON.stringify({ retained: retained.length, removed: [...removals], liaoCounts: liaoManifest.counts, eventCount: manifest.eventCount }, null, 2));
