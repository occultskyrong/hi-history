import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const WRITE = process.argv.includes('--write');
const VERIFY = process.argv.includes('--verify');
const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MING_ROOT = path.join(SITE_ROOT, 'data', 'dynasties', 'ming');
const TARGET_IDS = [
  'ming-1368-founding',
  'ming-1369-明军取陕西山西',
  'ming-1370-institutions',
  'ming-1370-liaobei',
  'ming-1371-明军入川',
  'ming-1372-chuxiong',
  'ming-1375-明廷遣使日本',
  'ming-1380-chancellery',
  'ming-1380-kongyin',
  'ming-1381-yunnan',
  'ming-1382-buyr-lake',
  'ming-1385-郭桓案株连扩大',
  'ming-1387-冯胜征纳哈出',
  'ming-1392-朱标去世',
  'ming-1395-hongwu-death',
  'ming-1395-朱元璋编《祖训录》',
  'ming-1399-jingnan',
  'ming-1400-东昌之战',
  'ming-1401-燕军劫大宁',
  'ming-1402-jingnan-end',
  'ming-1406-jiaozhi-conquest',
  'ming-1405-zhenghe',
  'ming-1408-《永乐大典》成书',
  'ming-1410-yongle-first-north',
  'ming-1412-朱棣营建北京宫殿',
  'ming-1415-陈诚出使西域',
  'ming-1417-郑和第五次下西洋',
  'ming-1421-capital',
  'ming-1422-yongle-last-north',
  'ming-1423-朱棣第四次北征'
  ,'ming-1424-yongle-death'
  ,'ming-1425-renxuan'
  ,'ming-1426-gaoxu'
  ,'ming-1428-明宣宗平定兀良哈'
  ,'ming-1430-周忱巡抚江南'
  ,'ming-1435-xuanzong-death'
  ,'ming-1436-明廷开放银矿'
  ,'ming-1439-邓茂七起义前福建矿乱'
  ,'ming-1441-luchuan'
  ,'ming-1442-王骥三征麓川'
  ,'ming-1445-明朝与瓦剌贸易'
  ,'ming-1447-叶宗留起义'
  ,'ming-1448-deng-maoqi'
  ,'ming-1449-beijing-defense'
  ,'ming-1449-tumu'
  ,'ming-1450-beijing-defense-aftermath'
  ,'ming-1450-明朝赎回英宗'
  ,'ming-1452-景帝易储'
  ,'ming-1455-苗民起义'
  ,'ming-1457-duomen'
];
const REMOVED_IDS = ['ming-1390-guohuan', 'ming-1426-le-an-surrender-of-han-king'];
const BANNED = /本条|这里只|不把|不能把|由此(?:可见|说明|认为|推断)|这说明|意味着|具有重要意义|此后仍需|不是.{0,40}而是|并非.{0,40}而是/u;
const PLACEHOLDER = /(?:卷0?XX\b|检索入口)/iu;

const replacements = {
  'ming-1368-founding': {
    event: {
      date: '洪武元年正月乙亥',
      title: '朱元璋即皇帝位，国号大明',
      summary: '1368年正月乙亥，朱元璋在钟山之阳祭告天地后即皇帝位，定国号“大明”、建元洪武；礼成后赴太庙追尊四代祖先，册立马氏为皇后、朱标为皇太子，并颁即位诏。',
      people: ['朱元璋'],
      places: ['钟山之阳', '应天府'],
      topics: ['建国', '即位', '洪武'],
      sourceCount: 2,
      temporal: {
        start: { year: 1368, month: 1, day: 4, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'day',
        certainty: 'confirmed'
      },
      afterEventIds: []
    },
    detail: {
      chronology: [
        {
          marker: '1368年正月乙亥',
          title: '南郊祭告与定国号',
          text: '朱元璋在钟山之阳南郊祭告天地，定有天下之号为“大明”，建元“洪武”；祝文列举其平定陈友谅、张士诚、方国珍等群雄的经过。'
        },
        {
          marker: '1368年正月乙亥',
          title: '郊坛即位',
          text: '南郊礼成后，朱元璋在郊坛南即皇帝位，丞相率百官北面行礼；仪卫随后导从入城。'
        },
        {
          marker: '1368年正月乙亥',
          title: '太庙追尊与册立后嗣',
          text: '朱元璋率朱标等奉神主入太庙，追尊四代祖考妣；其后命李善长奉册宝，册马氏为皇后、朱标为皇太子。'
        },
        {
          marker: '1368年正月丙子',
          title: '颁布即位诏',
          text: '李善长、徐达分任左、右丞相，诸功臣进爵；正月丙子，朝廷颁行即位诏。'
        }
      ],
      evidence: [
        {
          title: '《大明太祖高皇帝实录》卷29·洪武元年正月乙亥',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7029'
        },
        {
          title: '《明史》卷2·太祖二·洪武元年',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        }
      ],
      disputes: []
    }
  },
  'ming-1369-明军取陕西山西': {
    event: {
      date: '洪武二年三月—八月',
      title: '徐达军取陕西，平定庆阳',
      summary: '1369年，徐达军由蒲州渡河进入关中，先后到奉元、巩昌、平凉和延安；庆阳守将张良臣一度降明后复叛，八月徐达攻克庆阳并杀张良臣，陕西平定。',
      people: ['朱元璋', '徐达'],
      places: ['蒲州', '奉元', '平凉', '庆阳'],
      topics: ['北伐', '陕西', '统一战争'],
      sourceCount: 2,
      temporal: {
        start: { year: 1369, month: null, day: null, leapMonth: null },
        end: { year: 1369, month: null, day: null, leapMonth: null },
        calendar: 'unknown',
        precision: 'year',
        certainty: 'confirmed'
      },
      afterEventIds: ['ming-1368-founding']
    },
    detail: {
      chronology: [
        {
          marker: '1369年三月',
          title: '明军进入关中',
          text: '徐达由蒲州渡河，抵奉元；张思道遁走。徐达遣兵守鄜城，元守将施成来降并交出所受宣印。'
        },
        {
          marker: '1369年四月',
          title: '巩昌、临洮相继归附',
          text: '徐达下巩昌，冯胜到临洮后李思齐降明；徐达又袭破元豫王于西安州，关中军政据点继续易手。'
        },
        {
          marker: '1369年五月',
          title: '平凉、延安与庆阳降叛',
          text: '徐达自萧关下平凉，分遣诸将招谕隆德、靖宁、华亭等地，指挥朱明攻克延安；张良臣以庆阳降明，后又复叛。'
        },
        {
          marker: '1369年八月',
          title: '攻克庆阳',
          text: '徐达攻克庆阳，斩张良臣；《明史》在该月条下记“陕西平”。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷2·太祖二·洪武二年三月至八月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        },
        {
          title: '《大明太祖高皇帝实录》卷40·洪武二年三月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7040'
        },
        {
          title: '《大明太祖高皇帝实录》卷42·洪武二年五月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7042'
        }
      ],
      disputes: []
    }
  },
  'ming-1370-institutions': {
    event: {
      date: '洪武三年正月—十月',
      title: '明廷设大宗正院并令武臣讲经史',
      summary: '1370年，明廷设置大宗正院；正月北伐任将时定将帅名号，十月又采纳御史袁凯之议，命省台延聘儒士在午门轮直，向都督府诸将讲说经史。',
      people: ['朱元璋'],
      places: ['应天府', '午门', '都督府'],
      topics: ['官制', '宗室', '武官教育'],
      sourceCount: 2,
      temporal: {
        start: { year: 1370, month: 1, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: ['ming-1368-founding']
    },
    detail: {
      chronology: [
        {
          marker: '1370年正月',
          title: '北伐任将',
          text: '徐达被任为征虏大将军，李文忠、冯胜、邓愈、汤和为副将，分道北征；《明史》本纪同月并记诏求可任六部的贤才。'
        },
        {
          marker: '1370年',
          title: '设置大宗正院',
          text: '《明史·职官志》记洪武三年设置大宗正院，掌宗室属籍、陈请、封爵及婚嫁等事；此后改称宗人府。'
        },
        {
          marker: '1370年十月',
          title: '令儒士为武臣讲经史',
          text: '监察御史袁凯建议都督府延聘通经学古之士，供诸将朔望早朝后听讲；朱元璋采纳，敕省台延聘儒士于午门轮直说书。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷2·太祖二·洪武三年',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        },
        {
          title: '《明史》卷72·职官一·宗人府',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B772'
        },
        {
          title: '《大明太祖高皇帝实录》卷57·洪武三年十月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7057'
        }
      ],
      disputes: []
    }
  },
  'ming-1370-liaobei': {
    event: {
      date: '洪武三年正月—五月',
      title: '明军分道北伐，击破扩廓帖木儿部',
      summary: '1370年正月，徐达、李文忠、冯胜、邓愈、汤和分道北征；四月徐达在沈儿峪击破扩廓帖木儿部，五月取兴元；李文忠同月攻克应昌，俘元嗣君之子买的里八剌。',
      people: ['朱元璋', '徐达'],
      places: ['沈儿峪', '兴元', '应昌'],
      topics: ['北伐', '北元', '扩廓帖木儿'],
      sourceCount: 2,
      temporal: {
        start: { year: 1370, month: 1, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: ['ming-1369-明军取陕西山西']
    },
    detail: {
      chronology: [
        {
          marker: '1370年正月癸巳',
          title: '分道北征',
          text: '朝廷命徐达为征虏大将军，李文忠、冯胜、邓愈、汤和为副将，分道北征；徐达一路经西北进兵，李文忠一路出塞。'
        },
        {
          marker: '1370年二月',
          title: '李文忠取兴和',
          text: '李文忠攻下兴和后进兵察罕脑儿，俘获元平章竹贞。'
        },
        {
          marker: '1370年四月',
          title: '沈儿峪交战',
          text: '徐达在沈儿峪击破扩廓帖木儿部，降其部众，扩廓帖木儿北走和林。'
        },
        {
          marker: '1370年五月',
          title: '兴元、应昌相继攻下',
          text: '徐达取兴元；李文忠攻克应昌，元嗣君北走，买的里八剌被俘，明军又降五万余人。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷2·太祖二·洪武三年正月至五月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        },
        {
          title: '《大明太祖高皇帝实录》卷48·洪武三年正月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7048'
        }
      ],
      disputes: []
    }
  },
  'ming-1371-明军入川': {
    event: {
      date: '洪武四年正月—十月',
      title: '明军两路入蜀，明昇降',
      summary: '1371年正月，汤和、周德兴、廖永忠率舟师由瞿塘入蜀，傅友德、顾时率步骑由秦陇南下；六月夔州、重庆相继易手，明昇降；七月傅友德入成都，十月征蜀军还京。',
      people: ['汤和', '傅友德', '明升'],
      places: ['瞿塘', '阶州', '夔州', '重庆', '成都'],
      topics: ['统一战争', '明夏', '四川'],
      sourceCount: 2,
      temporal: {
        start: { year: 1371, month: 1, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: ['ming-1370-liaobei']
    },
    detail: {
      chronology: [
        {
          marker: '1371年正月丁亥',
          title: '两路进军',
          text: '汤和任征西将军，周德兴、廖永忠为副将，率舟师由瞿塘进军；傅友德任征虏前将军，顾时为副将，率步骑由秦、陇进军。'
        },
        {
          marker: '1371年四月',
          title: '傅友德攻下阶、文、隆、绵',
          text: '傅友德攻克阶州，文州、隆州、绵州相继归明。'
        },
        {
          marker: '1371年六月',
          title: '夔州、重庆易手',
          text: '傅友德攻克汉州，廖永忠攻克夔州；汤和到重庆，明昇出降。'
        },
        {
          marker: '1371年七月—十月',
          title: '成都归明与班师',
          text: '傅友德攻下成都，四川平定；十月征蜀军还京。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷2·太祖二·洪武四年正月至十月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        },
        {
          title: '《大明太祖高皇帝实录》卷64·洪武四年四月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7064'
        },
        {
          title: '《大明太祖高皇帝实录》卷68·洪武四年十月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7068'
        }
      ],
      disputes: []
    }
  },
  'ming-1372-chuxiong': {
    event: {
      date: '洪武五年正月—五月',
      title: '徐达军进至岭北，战败回守',
      summary: '1372年正月，徐达自雁门出师趋和林，李文忠由应昌、冯胜由甘肃分道进军；三月蓝玉在土剌河击败扩廓帖木儿，五月徐达军在岭北与元军交战失利，收兵守塞。',
      people: ['朱元璋', '徐达'],
      places: ['雁门', '和林', '土剌河', '岭北'],
      topics: ['北伐', '岭北之役', '北元'],
      sourceCount: 2,
      temporal: {
        start: { year: 1372, month: 1, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: ['ming-1370-liaobei']
    },
    detail: {
      chronology: [
        {
          marker: '1372年正月甲戌',
          title: '三路出师',
          text: '徐达任征虏大将军，自雁门趋和林；李文忠为左副将军，出应昌；冯胜为征西将军，取甘肃，三路共同征扩廓帖木儿。'
        },
        {
          marker: '1372年正月',
          title: '海运供给辽东',
          text: '靖海侯吴祯督海运，向辽东输送军饷。'
        },
        {
          marker: '1372年三月丁卯',
          title: '土剌河战事',
          text: '都督佥事蓝玉在土剌河击败扩廓帖木儿。'
        },
        {
          marker: '1372年五月壬子',
          title: '岭北失利',
          text: '徐达军进至岭北，与元军交战失利，收兵守塞。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷2·太祖二·洪武五年正月至五月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        },
        {
          title: '《大明太祖高皇帝实录》卷71·洪武五年正月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7071'
        },
        {
          title: '《大明太祖高皇帝实录》卷73·洪武五年五月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7073'
        }
      ],
      disputes: []
    }
  },
  'ming-1375-明廷遣使日本': {
    event: {
      year: 1371,
      date: '洪武四年十月癸巳',
      title: '日本遣僧祖来入贡',
      summary: '1371年十月癸巳，日本王良怀遣僧祖来进表笺，贡马与方物，并送还在明州、台州被掳的男女七十余人；明廷赐其文绮、僧衣，又令僧祖阐等护送归国。',
      people: ['朱元璋'],
      places: ['日本', '明州', '台州', '应天府'],
      topics: ['朝贡', '日本', '倭寇'],
      sourceCount: 2,
      temporal: {
        start: { year: 1371, month: 10, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: []
    },
    detail: {
      chronology: [
        {
          marker: '1369年三月',
          title: '杨载奉诏赴日',
          text: '明廷遣行人杨载诏谕日本，并诘问海寇侵扰沿海的缘由。'
        },
        {
          marker: '1370年三月',
          title: '赵秩入日宣谕',
          text: '朝廷又遣莱州府同知赵秩赴日；赵秩抵析木崖后先被守关者拒绝，后由书信通达良怀，才获接见。'
        },
        {
          marker: '1371年十月癸巳',
          title: '僧祖来朝',
          text: '良怀遣僧祖来进表笺，贡马和方物，并送还明州、台州被掳男女七十余人。'
        },
        {
          marker: '1371年十月',
          title: '赐物并护送返国',
          text: '明廷赐僧祖等文绮、帛与僧衣，临行又命僧祖阐、克勤等八人护送其使团归国，并赐良怀大统历、文绮和纱罗。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷322·列传第二百十·日本',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7322'
        },
        {
          title: '《大明太祖高皇帝实录》卷68·洪武四年十月癸巳',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7068'
        }
      ],
      disputes: []
    }
  },
  'ming-1380-chancellery': {
    event: {
      date: '洪武十三年正月戊戌',
      title: '胡惟庸伏诛，明廷罢中书省',
      summary: '1380年正月戊戌，左丞相胡惟庸及陈宁、涂节等伏诛；同月明廷罢中书省、废丞相等官，更定六部官秩，并把大都督府改为中、左、右、前、后五军都督府。',
      people: ['朱元璋'],
      places: ['应天府', '中书省', '五军都督府'],
      topics: ['胡惟庸案', '中书省', '中央官制'],
      sourceCount: 2,
      temporal: {
        start: { year: 1380, month: 1, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: []
    },
    detail: {
      chronology: [
        {
          marker: '1380年正月戊戌',
          title: '胡惟庸等伏诛',
          text: '左丞相胡惟庸以谋反伏诛，御史大夫陈宁、中丞涂节等同案伏诛。'
        },
        {
          marker: '1380年正月',
          title: '罢中书省与丞相',
          text: '朝廷罢中书省，废丞相等官，更定六部官秩。'
        },
        {
          marker: '1380年正月',
          title: '分置五军都督府',
          text: '原大都督府改为中、左、右、前、后五军都督府。'
        },
        {
          marker: '1380年五月—九月',
          title: '撤御史台并置谏院、四辅',
          text: '五月罢御史台，六月置谏院官，九月置四辅官。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷2·太祖二·洪武十三年正月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        },
        {
          title: '《大明太祖高皇帝实录》卷129·洪武十三年正月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7129'
        }
      ],
      disputes: []
    }
  },
  'ming-1380-kongyin': {
    event: {
      year: 1376,
      date: '洪武九年',
      title: '空印案查处',
      summary: '1376年考校钱谷册书时，朝廷查出地方文书预先用印；主印者被论死，佐贰以下杖责后戍远方。湖广按察使佥事郑士元因案被系狱，其弟郑士利上书申辩后与兄同输作江浦。',
      people: ['朱元璋'],
      places: ['应天府', '户部', '江浦'],
      topics: ['空印案', '钱谷', '刑狱'],
      sourceCount: 2,
      temporal: {
        start: { year: 1376, month: null, day: null, leapMonth: null },
        end: null,
        calendar: 'unknown',
        precision: 'year',
        certainty: 'confirmed'
      },
      afterEventIds: []
    },
    detail: {
      chronology: [
        {
          marker: '1376年',
          title: '考校钱谷册书',
          text: '朝廷考校钱谷册书时发现空印文书，随即立案查办。'
        },
        {
          marker: '1376年',
          title: '处分主印与佐贰官吏',
          text: '主印者被论死，佐贰以下官吏杖一百后戍远方；湖广按察使佥事郑士元亦因案被系狱。'
        },
        {
          marker: '1376年闰九月后',
          title: '郑士利上书',
          text: '星变后诏求直言，郑士利上书说明钱谷数字须由府合省、省合部，所用为合缝印，不是一纸一印。'
        },
        {
          marker: '1376年',
          title: '郑氏兄弟输作江浦',
          text: '郑士利上书后，朝廷未改前令；郑士元、郑士利兄弟一同输作江浦。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷139·列传第二十七·郑士利',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7139'
        },
        {
          title: '《明会要》卷24·刑法·空印事',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E6%9C%83%E8%A6%81/%E5%8D%B7024'
        }
      ],
      disputes: []
    }
  },
  'ming-1381-yunnan': {
    event: {
      date: '洪武十四年九月—十五年闰二月',
      title: '傅友德等征云南，攻下中庆与大理',
      summary: '1381年九月，傅友德任征南将军，蓝玉、沐英为副将征云南；明军入滇后，梁王把匝剌瓦尔密赴滇池死。1382年正月中庆、曲靖等路归明，闰二月蓝玉、沐英攻克大理。',
      people: ['朱元璋', '傅友德', '蓝玉', '沐英'],
      places: ['曲靖', '中庆', '滇池', '大理'],
      topics: ['云南', '梁王', '统一战争'],
      sourceCount: 2,
      temporal: {
        start: { year: 1381, month: 9, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: []
    },
    detail: {
      chronology: [
        {
          marker: '1381年九月壬午',
          title: '授将征云南',
          text: '傅友德任征南将军，蓝玉、沐英为左、右副将，率军征云南。'
        },
        {
          marker: '1381年',
          title: '梁王赴滇池死',
          text: '明军到达云南城后，梁王把匝剌瓦尔密赴滇池死；中庆路改为云南府。'
        },
        {
          marker: '1382年正月',
          title: '中庆、曲靖等路归明',
          text: '元曲靖宣慰司及中庆、澂江、武定诸路相继归明，朝廷诏告云南平定。'
        },
        {
          marker: '1382年闰二月',
          title: '攻克大理',
          text: '蓝玉、沐英攻克大理，分兵徇鹤庆、丽江、金齿，各地相继归明。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷2·太祖二·洪武十四年九月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B72'
        },
        {
          title: '《明史》卷3·太祖三·洪武十五年正月及闰月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B73'
        },
        {
          title: '《明史》卷313·列传第二百一·云南',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7313'
        },
        {
          title: '《大明太祖高皇帝实录》卷139·洪武十四年九月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7139'
        }
      ],
      disputes: []
    }
  },
  'ming-1382-buyr-lake': {
    event: {
      year: 1388,
      date: '洪武二十一年四月丙辰',
      title: '捕鱼儿海之战',
      summary: '1388年四月丙辰，蓝玉军在捕鱼儿海袭破北元主脱古思帖木儿营地；北元主与太子天保奴逃走，明军俘获其子地保奴、妃主王公及大批军民、印信、牲畜，八月班师。',
      people: ['蓝玉'],
      places: ['大宁', '庆州', '捕鱼儿海'],
      topics: ['北元', '捕鱼儿海', '北伐'],
      sourceCount: 3,
      temporal: {
        start: { year: 1388, month: 4, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: ['ming-1387-冯胜征纳哈出']
    },
    detail: {
      chronology: [
        {
          marker: '1387年九月丁未',
          title: '蓝玉受命北征',
          text: '蓝玉任征虏大将军，唐胜宗、郭英为副将，率军北征沙漠。'
        },
        {
          marker: '1388年四月',
          title: '由大宁趋捕鱼儿海',
          text: '蓝玉军自大宁进至庆州，得知脱古思帖木儿在捕鱼儿海，改由间道兼程前进。'
        },
        {
          marker: '1388年四月丙辰',
          title: '袭破北元主营',
          text: '明军抵捕鱼儿海后侦知北元营在海东北，蓝玉命王弼为前锋直扑其营；北元主与太子逃走。'
        },
        {
          marker: '1388年四月—八月',
          title: '俘获与班师',
          text: '明军俘获地保奴、妃主王公、官员军民及印信、牲畜；八月蓝玉师还，朝廷犒赏北征将士。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷3·太祖三·洪武二十年九月、二十一年四月及八月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B73'
        },
        {
          title: '《明史纪事本末》卷10·故元遗兵',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B710'
        },
        {
          title: '《大明太祖高皇帝实录》卷190·洪武二十一年四月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7190'
        }
      ],
      disputes: []
    }
  },
  'ming-1385-郭桓案株连扩大': {
    event: {
      date: '洪武十八年三月己丑',
      title: '郭桓盗官粮案发，户部侍郎伏诛',
      summary: '1385年三月己丑，户部侍郎郭桓因盗官粮被诛。朝廷随案追核户部及地方钱粮、税课文册，案件牵连多名中央和地方官吏；同年十月，朝廷颁行《大诰》。',
      people: ['朱元璋'],
      places: ['应天府', '户部'],
      topics: ['郭桓案', '钱粮', '刑狱'],
      sourceCount: 3,
      temporal: {
        start: { year: 1385, month: 3, day: null, leapMonth: false },
        end: null,
        calendar: 'chinese-lunisolar',
        precision: 'month',
        certainty: 'confirmed'
      },
      afterEventIds: []
    },
    detail: {
      chronology: [
        {
          marker: '1385年三月己丑',
          title: '郭桓伏诛',
          text: '户部侍郎郭桓以盗官粮被诛。'
        },
        {
          marker: '1385年',
          title: '追核钱粮与税课',
          text: '朝廷追核钱粮、税课等文册，案件由户部扩及中央六部和地方官吏。'
        },
        {
          marker: '1385年',
          title: '官吏与豪民被论治',
          text: '与郭桓案相关的官吏及隐漏税粮、鱼盐税课者被追论。'
        },
        {
          marker: '1385年十月己丑',
          title: '颁行大诰',
          text: '朝廷颁行《大诰》。'
        }
      ],
      evidence: [
        {
          title: '《明史》卷3·太祖三·洪武十八年三月、十月',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B73'
        },
        {
          title: '《明会要》卷24·刑法·郭桓案',
          url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E6%9C%83%E8%A6%81/%E5%8D%B7024'
        },
        {
          title: '《大明太祖高皇帝实录》卷172·洪武十八年三月',
          url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7172'
        }
      ],
      disputes: []
    }
  },
  'ming-1387-冯胜征纳哈出': {
    event: {
      date: '洪武二十年正月—九月',
      title: '冯胜军征纳哈出，纳哈出降',
      summary: '1387年正月，冯胜任征虏大将军，傅友德、蓝玉为副将征纳哈出；三月出松亭关并筑大宁等城，六月越金山后纳哈出降；九月纳哈出至京，受封海西侯。',
      people: ['傅友德', '蓝玉'],
      places: ['松亭关', '大宁', '金山', '辽东'],
      topics: ['纳哈出', '辽东', '北伐'],
      sourceCount: 2,
      temporal: { start: { year: 1387, month: 1, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: []
    },
    detail: {
      chronology: [
        { marker: '1387年正月癸丑', title: '授将出征', text: '冯胜任征虏大将军，傅友德、蓝玉为副将，率军征讨纳哈出。' },
        { marker: '1387年三月辛亥', title: '出松亭关筑城', text: '冯胜军出松亭关，修筑大宁、宽河、会州、富峪四城。' },
        { marker: '1387年六月', title: '越金山受降', text: '冯胜军越过金山，纳哈出率部投降。' },
        { marker: '1387年八月—九月', title: '换将与封侯', text: '冯胜被收回将军印，蓝玉摄军事；九月纳哈出到京，受封海西侯。' }
      ],
      evidence: [
        { title: '《明史》卷3·太祖三·洪武二十年正月至九月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B73' },
        { title: '《大明太祖高皇帝实录》卷180·洪武二十年正月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7180' },
        { title: '《大明太祖高皇帝实录》卷185·洪武二十年九月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7185' }
      ], disputes: []
    }
  },
  'ming-1392-朱标去世': {
    event: {
      date: '洪武二十五年四月', title: '皇太子朱标薨，朱允炆继立皇太孙',
      summary: '1392年四月，皇太子朱标薨。九月，朱元璋立朱标次子朱允炆为皇太孙；朱允炆参与裁定奏章和修改律令，成为皇位继承人。',
      people: ['朱元璋'], places: ['应天府'], topics: ['皇位继承', '朱标', '朱允炆'], sourceCount: 2,
      temporal: { start: { year: 1392, month: 4, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' }, afterEventIds: []
    },
    detail: {
      chronology: [
        { marker: '1392年四月', title: '朱标去世', text: '皇太子朱标在洪武二十五年四月去世。' },
        { marker: '1392年九月', title: '册立皇太孙', text: '朱元璋册立朱标次子朱允炆为皇太孙。' },
        { marker: '1392年后', title: '参与裁定奏章', text: '朱允炆继续参与裁定奏章，并以宽大之意协助处理政务。' },
        { marker: '1392年后', title: '修订律令', text: '朱允炆请遍考礼经及历朝刑法，改定《洪武律》中畸重条文。' }
      ],
      evidence: [
        { title: '《明史》卷3·太祖三·洪武二十五年四月及九月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B73' },
        { title: '《明史》卷4·恭闵帝·朱允炆', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B74' },
        { title: '《大明太祖高皇帝实录》卷218·洪武二十五年六月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7218' }
      ], disputes: []
    }
  },
  'ming-1395-hongwu-death': {
    event: {
      year: 1398, date: '洪武三十一年闰五月乙酉', title: '朱元璋崩，朱允炆即位',
      summary: '1398年闰五月乙酉，朱元璋在西宫崩，年七十一；遗诏命皇太孙朱允炆即位，内外文武同心辅政。朱允炆于辛卯即皇帝位，大赦天下，次年改元建文。',
      people: ['朱元璋'], places: ['西宫', '应天府', '孝陵'], topics: ['朱元璋', '建文帝', '皇位继承'], sourceCount: 2,
      temporal: { start: { year: 1398, month: 5, day: null, leapMonth: true }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' }, afterEventIds: ['ming-1392-朱标去世']
    },
    detail: {
      chronology: [
        { marker: '1398年五月甲寅', title: '朱元璋不豫', text: '朱元璋身体不适，仍命杨文、郭英分从燕王、辽王备御开平。' },
        { marker: '1398年闰五月癸未', title: '病势加重', text: '朱元璋病势加重。' },
        { marker: '1398年闰五月乙酉', title: '遗诏与崩逝', text: '朱元璋在西宫崩，遗诏命皇太孙朱允炆即位，并规定丧祭仪物及臣民哭临期限。' },
        { marker: '1398年闰五月辛卯', title: '朱允炆即位', text: '朱允炆即皇帝位，大赦天下，定次年为建文元年。' }
      ],
      evidence: [
        { title: '《明史》卷3·太祖三·洪武三十一年闰五月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B73' },
        { title: '《明史》卷4·恭闵帝·洪武三十一年闰五月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B74' },
        { title: '《大明太祖高皇帝实录》卷257·洪武三十一年闰五月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7257' }
      ], disputes: []
    }
  },
  'ming-1395-朱元璋编《祖训录》': {
    event: {
      date: '洪武二十八年', title: '《祖训录》重定，更名《皇明祖训》',
      summary: '1395年，朱元璋重定《祖训录》，更名为《皇明祖训》。该书此前始纂于1369年，1373年书成，1376年又加修订；重定本保留宗室、官制、法律、兵卫等篇目。',
      people: ['朱元璋'], places: ['应天府'], topics: ['皇明祖训', '宗室', '制度'], sourceCount: 2,
      temporal: { start: { year: 1395, month: null, day: null, leapMonth: null }, end: null, calendar: 'unknown', precision: 'year', certainty: 'confirmed' }, afterEventIds: []
    },
    detail: {
      chronology: [
        { marker: '1369年', title: '开始编纂', text: '《祖训录》开始编纂，初定篇目包括祖训首章、持守、慎国政、法律、职制、兵卫等。' },
        { marker: '1373年五月', title: '书成刊印', text: '《祖训录》书成，朱元璋自为序，又命宋濂作序，命翰林编辑成书、礼部刊印。' },
        { marker: '1376年', title: '增修祖训', text: '朝廷对《祖训录》再加修订。' },
        { marker: '1395年', title: '重定并更名', text: '朱元璋重定《祖训录》，改名《皇明祖训》。' }
      ],
      evidence: [
        { title: '《皇明祖训》卷1·书名与编纂沿革', url: 'https://zh.wikisource.org/zh-hans/%E7%9A%87%E6%98%8E%E7%A5%96%E8%A8%93' },
        { title: '《大明太祖高皇帝实录》卷236·洪武二十八年正月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E5%A4%AA%E7%A5%96%E9%AB%98%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7236' }
      ], disputes: []
    }
  },
  'ming-1398-jianwen': {
    event: {
      date: '洪武三十一年闰五月辛卯—建文元年正月',
      title: '朱允炆即位，改元建文',
      summary: '1398年闰五月，朱元璋崩后，皇太孙朱允炆于辛卯即皇帝位并大赦天下，命以次年为建文元年。1399年正月，朝廷正式以建文纪年，朱允炆即建文帝。',
      people: ['朱允炆'],
      places: ['应天府'],
      topics: ['建文帝', '即位', '皇位继承'],
      sourceCount: 2,
      temporal: { start: { year: 1398, month: 5, day: null, leapMonth: true }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1395-hongwu-death']
    },
    detail: {
      chronology: [
        { marker: '1398年闰五月乙酉', title: '朱元璋崩逝', text: '朱元璋崩于西宫，遗诏命皇太孙朱允炆即位；皇位承继由皇太孙而非诸王完成。' },
        { marker: '1398年闰五月辛卯', title: '朱允炆即皇帝位', text: '朱允炆即皇帝位，朝廷颁行大赦；《明史》记其即位当日葬朱元璋于孝陵。' },
        { marker: '1398年闰五月', title: '确定新年号', text: '即位诏令以次年为建文元年，建立朱允炆在位时的纪年。' },
        { marker: '1399年正月', title: '建文纪年开始', text: '朝廷进入建文元年，以建文年号处理政令和朝会。' }
      ],
      evidence: [
        { title: '《明史》卷4·恭闵帝·洪武三十一年闰五月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B74' },
        { title: '《大明文皇帝实录》卷1·洪武三十一年闰五月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7001' }
      ], disputes: []
    }
  },
  'ming-1399-jingnan': {
    event: {
      date: '建文元年七月癸酉',
      title: '燕王朱棣起兵，号“靖难”',
      summary: '1399年七月癸酉，燕王朱棣诱杀北平都指挥谢贵、布政使张昺，夺取北平九门；他上书指齐泰、黄子澄为奸臣，自署官属，称所率军队为“靖难”，靖难之役开始。',
      people: ['朱允炆', '朱棣'],
      places: ['北平', '端礼门', '居庸关', '怀来'],
      topics: ['靖难之役', '北平', '朱棣'],
      sourceCount: 2,
      temporal: { start: { year: 1399, month: 7, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1395-hongwu-death']
    },
    detail: {
      chronology: [
        { marker: '1399年六月', title: '北平王府戒备', text: '燕山百户倪谅告变后，朝廷逮捕王府官校，谢贵、张昺率兵守卫燕王府；朱棣命张玉、朱能潜纳勇士八百人入府。' },
        { marker: '1399年七月癸酉', title: '夺取北平九门', text: '朱棣把壮士藏在端礼门内，诱谢贵、张昺入府擒杀；王府军继而攻城，至次日攻取北平九门。' },
        { marker: '1399年七月', title: '上书并号靖难', text: '朱棣上书称齐泰、黄子澄为奸臣，援引《祖训录》中亲王“训兵待命”的文字，自署官属，号其师为“靖难”。' },
        { marker: '1399年七月—八月', title: '控制北平周边关隘', text: '燕军攻取居庸关，击破怀来宋忠军，随后取密云、遵化并使永平归附；八月朝廷任耿炳文为大将军出师讨燕。' }
      ],
      evidence: [
        { title: '《明史》卷5·成祖一·建文元年七月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B75' },
        { title: '《大明文皇帝实录》卷2·建文元年七月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7002' }
      ], disputes: []
    }
  },
  'ming-1400-东昌之战': {
    event: {
      date: '建文二年十二月乙卯',
      title: '东昌之战，燕军败退，张玉战死',
      summary: '1400年十二月乙卯，燕军在东昌与盛庸军交战，盛庸以火器、劲弩攻击，平安军赶到后合围燕军；朱棣突围北返，燕军死伤数万人，主将张玉在战斗中阵亡。',
      people: ['朱棣'],
      places: ['东昌', '山东'],
      topics: ['靖难之役', '东昌之战', '张玉'],
      sourceCount: 2,
      temporal: { start: { year: 1400, month: 12, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1399-jingnan']
    },
    detail: {
      chronology: [
        { marker: '1400年秋', title: '燕军解济南围北返', text: '燕军围攻济南未克，八月在盛庸、铁铉夜袭后撤回北平；建文朝改由盛庸统兵，军队继续驻守山东。' },
        { marker: '1400年十二月丁酉', title: '燕军进至东昌', text: '朱棣南下后先在滑口击破孙霖所部，继而向东昌推进，与盛庸军接战。' },
        { marker: '1400年十二月乙卯', title: '盛庸设火器劲弩', text: '盛庸在东昌以火器、劲弩攻击燕军；平安军随后赶到，数层合围燕军。' },
        { marker: '1400年十二月', title: '朱棣突围北返', text: '朱棣在合围中脱出，燕军死伤数万人，张玉战死；朱棣次年正月在威县、深州再与建文军交战后北返。' }
      ],
      evidence: [
        { title: '《明史》卷5·成祖一·建文二年十二月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B75' },
        { title: '《大明文皇帝实录》卷7·建文二年十二月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7003' }
      ], disputes: []
    }
  },
  'ming-1401-燕军劫大宁': {
    event: {
      year: 1399,
      date: '建文元年十月壬寅',
      title: '燕军劫大宁，挟宁王朱权南还',
      summary: '1399年十月壬寅，朱棣以计进入大宁城，停留七日后挟宁王朱权南还，并带走大宁军及朵颜三卫士卒；燕军在会州重编五军，返回松亭关，稳定北平以北的军力。',
      people: ['朱棣'],
      places: ['大宁', '会州', '松亭关', '北平'],
      topics: ['靖难之役', '大宁', '宁王朱权'],
      sourceCount: 2,
      temporal: { start: { year: 1399, month: 10, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1399-jingnan']
    },
    detail: {
      chronology: [
        { marker: '1399年九月', title: '燕军转向大宁', text: '朱棣援救永平后追击吴高，继而率军北趋大宁；李景隆得知燕军北行后转而围攻北平。' },
        { marker: '1399年十月壬寅', title: '朱棣入大宁城', text: '朱棣以计入大宁城，与宁王朱权相见；《明史》记其在城中停留七日。' },
        { marker: '1399年十月', title: '挟宁王与部众南归', text: '朱棣挟朱权南还，带走大宁军及朵颜三卫士卒；十月乙卯抵会州。' },
        { marker: '1399年十月', title: '会州编置五军', text: '燕军在会州编置中、左、右、前、后五军，随后由松亭关南返；北平守军仍与李景隆军相持。' }
      ],
      evidence: [
        { title: '《明史》卷5·成祖一·建文元年十月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B75' },
        { title: '《大明文皇帝实录》卷4下·建文元年十月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7003' }
      ], disputes: []
    }
  },
  'ming-1402-jingnan-end': {
    event: {
      date: '建文四年六月乙丑—己巳',
      title: '燕军入南京，朱棣即帝位',
      summary: '1402年六月，燕军渡江后至龙潭，谷王朱橞、李景隆打开金川门纳军，南京陷落，宫中起火，朱允炆不知所终；朱棣随后谒孝陵，于己巳在奉天殿即皇帝位。',
      people: ['朱允炆', '朱棣'],
      places: ['金川门', '南京', '龙江', '孝陵'],
      topics: ['靖难之役', '南京陷落', '朱棣即位'],
      sourceCount: 2,
      temporal: { start: { year: 1402, month: 6, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1399-jingnan']
    },
    detail: {
      chronology: [
        { marker: '1402年六月癸丑—乙卯', title: '渡江与高资港交战', text: '陈瑄率舟师归附燕军后，朱棣祭告大江，从瓜州渡江；盛庸在高资港迎战失利，燕军向南京推进。' },
        { marker: '1402年六月戊午—庚申', title: '镇江归附与进至龙潭', text: '镇江守将童俊归附，燕军至龙潭；建文朝先后派李景隆、茹瑺、王佐及谷王朱橞、安王朱楹议和，朱棣未接受。' },
        { marker: '1402年六月乙丑', title: '金川门开，南京陷落', text: '谷王朱橞、李景隆开金川门纳燕军，南京陷落；宫中起火，《明史》记朱允炆不知所终。' },
        { marker: '1402年六月丙寅—己巳', title: '谒孝陵并即位', text: '朱棣驻龙江后分命诸将守城，诸王群臣上表劝进；他谒孝陵后，在奉天殿即皇帝位。' }
      ],
      evidence: [
        { title: '《明史》卷4·恭闵帝·建文四年六月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B74' },
        { title: '《大明文皇帝实录》卷9下·建文四年六月', url: 'https://zh.wikisource.org/zh-hans/%E5%A4%A7%E6%98%8E%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7008' }
      ], disputes: []
    }
  },
  'ming-1406-jiaozhi-conquest': {
    event: {
      date: '永乐四年七月—五年',
      title: '张辅、沐晟分道进兵，攻取安南',
      summary: '1406年七月，明军自广西凭祥、云南蒙自分道进兵安南；朱能病卒后，张辅代为大将军。明军攻下多邦城与东、西二都，1407年擒胡季犛父子，明廷随后改安南为交阯并设置布政、按察等官署。',
      people: ['朱棣', '张辅', '沐晟'],
      places: ['凭祥', '蒙自', '多邦城', '东都', '交阯'],
      topics: ['交阯', '安南', '永乐南征'],
      sourceCount: 2,
      temporal: { start: { year: 1406, month: null, day: null, leapMonth: null }, end: { year: 1407, month: null, day: null, leapMonth: null }, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1402-jingnan-end']
    },
    detail: {
      chronology: [
        { marker: '1406年七月', title: '两路出兵', text: '张辅、沐晟所部自广西凭祥和云南蒙自分道进入安南；朱能原为大将军，行军中病卒，张辅接替统军。' },
        { marker: '1406年冬', title: '攻取多邦与两都', text: '张辅军入坡垒关后传檄陈列胡季犛罪状，在昌江架设浮桥，继而攻下多邦城，进取交阯东都和西都。' },
        { marker: '1407年正月', title: '木丸江、富良江交战', text: '明军在木丸江击破胡军，又在富良江交战；张辅继续追击，兵锋转向日南州奇罗海口一带。' },
        { marker: '1407年', title: '擒胡季犛父子并改置交阯', text: '胡季犛及其子胡汉苍在高望山被擒。张辅上奏安南耆老请依郡县制，朝廷改安南为交阯，设置布政使司、按察使司等官署。' }
      ],
      evidence: [
        { title: '《明史》卷321·张辅传·永乐四年至五年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7321' },
        { title: '《大明太宗孝文皇帝实录》卷61·永乐四年十一月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E6%88%90%E7%A5%96%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7057' }
      ], disputes: []
    }
  },
  'ming-1405-zhenghe': {
    event: {
      year: 1405,
      date: '永乐三年六月—五年九月',
      title: '郑和等奉命通使西洋',
      summary: '1405年六月，朱棣命郑和、王景弘等通使西洋，随行将士二万七千八百余人，船队自刘家港泛海，经福建五虎门出航，首达占城并遍历诸国；1407年九月，郑和率各国使者回到明廷。',
      people: ['郑和'],
      places: ['刘家港', '五虎门', '占城', '旧港'],
      topics: ['郑和下西洋', '航海', '朝贡外交'],
      sourceCount: 2,
      temporal: { start: { year: 1405, month: null, day: null, leapMonth: null }, end: { year: 1407, month: null, day: null, leapMonth: null }, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1402-jingnan-end']
    },
    detail: {
      chronology: [
        { marker: '1405年六月', title: '受命出使', text: '朱棣命郑和及王景弘等通使西洋，编入将士二万七千八百余人，配给金帛；《明史》记船队中有长四十四丈、宽十八丈的大舶六十二艘。' },
        { marker: '1405年', title: '自刘家港至五虎门出航', text: '船队先由苏州刘家港泛海至福建，再由福建五虎门扬帆，首达占城，携带诏书与金帛给赐沿途诸国君长。' },
        { marker: '航程中', title: '旧港擒陈祖义', text: '旧港酋长陈祖义曾劫掠商旅。郑和遣人招谕后，陈祖义诈降并图谋劫掠船队，郑和察觉后将其擒获。' },
        { marker: '1407年九月', title: '诸国使者随船朝见', text: '郑和等返还明廷，所经诸国使者随船入朝；郑和献陈祖义俘虏，朝廷随后处置陈祖义。' }
      ],
      evidence: [
        { title: '《明史》卷304·郑和传·永乐三年至五年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7304' },
        { title: '《浪迹丛谈》卷6·郑和七下西洋', url: 'https://zh.wikisource.org/zh-hans/%E6%B5%AA%E8%B7%A1%E5%8F%A2%E8%AB%87/%E5%8D%B706' }
      ], disputes: []
    }
  },
  'ming-1408-《永乐大典》成书': {
    event: {
      year: 1407,
      date: '永乐五年十一月',
      title: '重修《文献大成》告成，赐名《永乐大典》',
      summary: '1407年十一月，姚广孝、解缙等奏进重修的《文献大成》，朱棣赐名《永乐大典》并为之作序。重修工作由朝廷征集通晓典籍的儒士与书手，开馆文渊阁，按韵编次古今书籍材料。',
      people: ['朱棣'],
      places: ['文渊阁', '南京'],
      topics: ['永乐大典', '典籍编纂', '文渊阁'],
      sourceCount: 2,
      temporal: { start: { year: 1407, month: 11, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1402-jingnan-end']
    },
    detail: {
      chronology: [
        { marker: '1403年', title: '命解缙纂集类书', text: '朱棣命解缙等汇集经、史、子、集及百工技艺等书，起初定名《文献大成》，以韵统字并按字系事。' },
        { marker: '1404年后', title: '改命姚广孝等重修', text: '初稿完成后，朱棣认为采录未备，命姚广孝、刘季箎、解缙等主持重修；礼部选取中外官员、宿儒和能书生员，开馆于文渊阁。' },
        { marker: '1407年十一月', title: '书成改赐书名', text: '姚广孝等奏进重修《文献大成》，朱棣改赐名《永乐大典》，并自制序文冠于卷首。' },
        { marker: '1407年十一月后', title: '装帧与存贮', text: '编纂成果按韵分类装帧，记载有一万余册；书成后由朝廷赏赐参与纂修人员。' }
      ],
      evidence: [
        { title: '《明史》卷96·艺文一·永乐四年访购遗书', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B796' },
        { title: '《四库全书总目提要》卷137·永乐大典', url: 'https://zh.wikisource.org/zh-hans/%E5%9B%9B%E5%BA%AB%E5%85%A8%E6%9B%B8%E7%B8%BD%E7%9B%AE%E6%8F%90%E8%A6%81/%E5%8D%B7137' }
      ], disputes: []
    }
  },
  'ming-1410-yongle-first-north': {
    event: {
      date: '永乐八年三月—五月',
      title: '朱棣北征，斡难河击败本雅失里',
      summary: '1410年三月，朱棣部署中军、左右哨与左右掖北征；五月，明军在斡难河追及本雅失里并击败其部，本雅失里仅率七骑渡河逃走。朱棣随后于饮马河下令班师，北征军返回。',
      people: ['朱棣'],
      places: ['斡难河', '饮马河', '五原峰', '漠北'],
      topics: ['永乐北征', '鞑靼', '本雅失里'],
      sourceCount: 2,
      temporal: { start: { year: 1410, month: 3, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1402-jingnan-end']
    },
    detail: {
      chronology: [
        { marker: '1410年三月', title: '分定中军与四翼', text: '朝廷命王友督中军、柳升副之，何福督左哨、郑亨督右哨，陈懋督左掖、刘才督右掖；刘江等又分任前哨与神机等军。' },
        { marker: '1410年五月初', title: '获知鞑靼部众离散', text: '明军至环翠阜后得报，本雅失里欲与阿鲁台西走而阿鲁台不从，部众互相离散；朱棣命诸将渡饮马河并分兵追本雅失里。' },
        { marker: '1410年五月十三日', title: '斡难河击败本雅失里', text: '明军至斡难河，追及本雅失里所部。本雅失里拒战，朱棣登山布阵，命先锋逆击，敌军溃败；本雅失里率七骑渡河逃走。' },
        { marker: '1410年五月二十日', title: '饮马河班师', text: '军队返至饮马河，朱棣下令班师，并遣使以捷书告知皇太子；诏书记录五月十三日在斡难河交战及追击经过。' }
      ],
      evidence: [
        { title: '《明史》卷7·成祖三·永乐八年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B77' },
        { title: '《大明太宗孝文皇帝实录》卷104·永乐八年五月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E6%88%90%E7%A5%96%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B70101' }
      ], disputes: []
    }
  },
  'ming-1412-朱棣营建北京宫殿': {
    event: {
      year: 1417,
      date: '永乐十五年六月—十八年冬',
      title: '北京宫殿、坛庙工程兴工',
      summary: '1417年六月，北京宫殿、坛庙、门阙等工程开始施工，皇城东南另建皇太孙宫，东安门外建诸王邸。工程延续至1420年冬完成，北京郊庙宫殿随之告成。',
      people: ['朱棣'],
      places: ['北京', '皇城', '东安门', '紫禁城'],
      topics: ['北京营建', '宫殿', '坛庙'],
      sourceCount: 3,
      temporal: { start: { year: 1417, month: null, day: null, leapMonth: null }, end: { year: 1420, month: null, day: null, leapMonth: null }, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1402-jingnan-end']
    },
    detail: {
      chronology: [
        { marker: '1416年十一月', title: '复议营建北京', text: '朱棣自北京返回后，工部请求择日兴工；朝廷命文武群臣复议，北京河山、漕运与营建条件成为议奏内容。' },
        { marker: '1417年六月', title: '宫殿、坛庙工程开工', text: '北京营建自永乐十五年六月兴工，工程包括宫殿、门阙、坛场与郊庙，规制参照南京。' },
        { marker: '1417年', title: '增建皇太孙宫与王邸', text: '皇城东南营建皇太孙宫，东安门外营建诸王邸；有关记录称诸王邸合计屋八千三百五十楹。' },
        { marker: '1420年冬', title: '北京郊庙宫殿告成', text: '工程至永乐十八年冬完成；《明史》本纪记同年十二月北京郊庙宫殿成。' }
      ],
      evidence: [
        { title: '《明史》卷7·成祖三·永乐十八年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B77' },
        { title: '《日下旧闻考》卷4·北京营建', url: 'https://zh.wikisource.org/zh-hans/%E6%97%A5%E4%B8%8B%E8%88%8A%E8%81%9E%E8%80%83/%E5%8D%B7004' },
        { title: '《钦定古今图书集成》卷44·北京宫殿', url: 'https://zh.wikisource.org/zh-hans/%E6%AC%BD%E5%AE%9A%E5%8F%A4%E4%BB%8A%E5%9C%96%E6%9B%B8%E9%9B%86%E6%88%90/%E7%B6%93%E6%BF%9F%E5%BD%99%E7%B7%A8/%E8%80%83%E5%B7%A5%E5%85%B8/%E7%AC%AC044%E5%8D%B7' }
      ], disputes: []
    }
  },
  'ming-1415-陈诚出使西域': {
    event: {
      year: 1414,
      date: '永乐十二年正月—十三年',
      title: '陈诚出使哈烈等西域诸国',
      summary: '1414年正月，陈诚自肃州卫出发，经嘉峪关西行，沿途经过哈密、火州、撒马儿罕等地；闰九月抵哈烈。次年陈诚返还，所经十七国的山川、道路、物产和风俗被整理为《西域行程记》等记述。',
      people: ['陈诚'],
      places: ['肃州卫', '嘉峪关', '撒马儿罕', '哈烈'],
      topics: ['西域使节', '陈诚', '哈烈'],
      sourceCount: 2,
      temporal: { start: { year: 1414, month: null, day: null, leapMonth: null }, end: { year: 1415, month: null, day: null, leapMonth: null }, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      afterEventIds: []
    },
    detail: {
      chronology: [
        { marker: '1414年正月十三日', title: '肃州卫首途', text: '陈诚与李暹自陕西行都司肃州卫城北门外出发，在关外祭祀西域应祀之神；正月十七日越过嘉峪关，进入关西道路。' },
        { marker: '1414年春夏', title: '经哈密、火州等地西行', text: '使团沿驿道经哈密、火州、土鲁番等地，继续向别失八里、撒马儿罕方向行进，并逐日记录营地、山川与行程。' },
        { marker: '1414年闰九月十四日', title: '抵达哈烈', text: '使团经撒马儿罕向西南行进，闰九月十四日抵哈烈城东，在途历时九个月。' },
        { marker: '1415年', title: '返程与进献行记', text: '陈诚返程所经哈烈、撒马儿罕、别失八里、俺都淮等十七国，将所见山川、人物和风俗整理为西域行记进献朝廷。' }
      ],
      evidence: [
        { title: '《西域行程记》卷1·永乐十二年正月出行', url: 'https://zh.wikisource.org/zh-hans/%E8%A5%BF%E5%9F%9F%E8%A1%8C%E7%A8%8B%E8%A8%98' },
        { title: '《钦定古今图书集成》卷86·火州与西域使节', url: 'https://zh.wikisource.org/zh-hans/%E6%AC%BD%E5%AE%9A%E5%8F%A4%E4%BB%8A%E5%9C%96%E6%9B%B8%E9%9B%86%E6%88%90/%E6%96%B9%E8%BC%BF%E5%BD%99%E7%B7%A8/%E9%82%8A%E8%A3%94%E5%85%B8/%E7%AC%AC086%E5%8D%B7' }
      ], disputes: []
    }
  },
  'ming-1417-郑和第五次下西洋': {
    event: {
      year: 1416,
      date: '永乐十四年冬—十七年七月',
      title: '郑和第五次下西洋',
      summary: '1416年冬，满剌加、古里等十九国使者辞归，朱棣命郑和等随使者前往，赐予各国君长。郑和船队至西洋诸国后返航，1417年七月回到明廷；这次航行在郑和七次出使的序列中为第五次。',
      people: ['郑和'],
      places: ['满剌加', '古里', '西洋'],
      topics: ['郑和下西洋', '航海', '朝贡外交'],
      sourceCount: 2,
      temporal: { start: { year: 1416, month: null, day: null, leapMonth: null }, end: { year: 1417, month: null, day: null, leapMonth: null }, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1405-zhenghe']
    },
    detail: {
      chronology: [
        { marker: '1416年冬', title: '十九国使者辞归', text: '满剌加、古里等十九国使者在明廷朝贡后辞归，朝廷命郑和等人偕同出使，携带赐给诸国君长的物品。' },
        { marker: '1416年十二月', title: '船队奉命西行', text: '《明史·郑和传》将这次出使置于永乐十四年冬的奉命之后；船队沿既有海路前往西洋各国。' },
        { marker: '航程中', title: '向诸国君长颁赐', text: '郑和等依奉命向前来朝贡诸国的君长颁赐，行程所涉满剌加、古里等国与前次来朝使者相衔接。' },
        { marker: '1417年七月庚申', title: '郑和返还', text: '《明史·成祖本纪》记永乐十七年七月庚申郑和还；第五次下西洋由此结束。' }
      ],
      evidence: [
        { title: '《明史》卷304·郑和传·永乐十四年至十七年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7304' },
        { title: '《大明太宗文皇帝实录》卷191·永乐十五年七月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E6%88%90%E7%A5%96%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B70168' }
      ], disputes: []
    }
  },
  'ming-1421-capital': {
    event: {
      date: '永乐十九年正月甲子朔',
      title: '北京定为京师，南京更名南京',
      summary: '1421年正月甲子朔，明廷在北京奉安五庙神主，朱棣于奉天殿受朝贺；朝廷同月正名北京为“京师”，不再称“行在”，南京改称南京，并调整北京留守、行部与中央官署的设置。',
      people: ['朱棣'],
      places: ['北京', '南京', '奉天殿', '太庙'],
      topics: ['迁都', '京师', '两京制度'],
      sourceCount: 2,
      temporal: { start: { year: 1421, month: 1, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1412-朱棣营建北京宫殿']
    },
    detail: {
      chronology: [
        { marker: '1420年九月—十二月', title: '预告两京名称并完成建筑', text: '永乐十八年九月，朝廷诏告次年改京师为南京、北京为京师；十一月颁迁都诏，十二月北京郊庙宫殿告成。' },
        { marker: '1421年正月甲子朔', title: '奉安神主与受朝贺', text: '朱棣奉安五庙神主于北京太庙，皇太子、皇太孙及沐晟分赴天地、社稷、山川诸坛奉安神主；礼毕后，朱棣在奉天殿受朝贺。' },
        { marker: '1421年正月', title: '北京正名京师', text: '朝廷令礼部正名京师，不再称北京为“行在”；《明史·地理志》记北京留守行后军都督府与北京行部相继废罢，六部直隶。' },
        { marker: '1421年', title: '南京改称南京', text: '此前的京师改称南京，明廷以北京为京师、南京为南京的两京名称在当年正月正式施行。' }
      ],
      evidence: [
        { title: '《明史》卷7·成祖三·永乐十九年正月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B77' },
        { title: '《大明太宗文皇帝实录》卷233·永乐十九年正月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E6%88%90%E7%A5%96%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7228' }
      ], disputes: []
    }
  },
  'ming-1422-yongle-last-north': {
    event: {
      date: '永乐二十年二月—九月',
      title: '朱棣第三次北征，阿鲁台北遁',
      summary: '1422年二月，明廷为北征征发民夫二十三万五千余人、运粮三十七万石；三月朱棣亲征阿鲁台。七月阿鲁台弃辎重北遁，明军焚其辎重并在屈裂儿河击败兀良哈部众，九月朱棣返抵京师。',
      people: ['朱棣', '阿鲁台'],
      places: ['兴和', '开平', '阔欒海', '屈裂儿河'],
      topics: ['永乐北征', '鞑靼', '阿鲁台'],
      sourceCount: 2,
      temporal: { start: { year: 1422, month: 2, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1421-capital']
    },
    detail: {
      chronology: [
        { marker: '1422年二月', title: '征发军粮', text: '隆平侯张信、兵部尚书李庆分督北征军饷，征役民夫二十三万五千余人，运粮三十七万石。' },
        { marker: '1422年三月', title: '亲征阿鲁台', text: '阿鲁台侵兴和，都指挥王唤战死；朱棣随即亲征，命皇太子监国，自京师出发，至鸡鸣山时阿鲁台已北遁。' },
        { marker: '1422年六月—七月', title: '进至应昌与阔欒海', text: '明军由开平出应昌，结方阵行进；七月阿鲁台将马驼、牛羊和辎重弃于阔欒海侧北走，明军焚毁辎重并收取牲畜。' },
        { marker: '1422年七月—九月', title: '击兀良哈并还京', text: '朱棣命步骑二万分五道进军，在屈裂儿河击败兀良哈部众，追击三十里；八月诸将献捷，九月朱棣回到京师。' }
      ],
      evidence: [
        { title: '《明史》卷7·成祖三·永乐二十年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B77' },
        { title: '《钦定古今图书集成》卷190·陈懋与永乐二十年北征', url: 'https://zh.wikisource.org/zh-hans/%E6%AC%BD%E5%AE%9A%E5%8F%A4%E4%BB%8A%E5%9C%96%E6%9B%B8%E9%9B%86%E6%88%90/%E7%B6%93%E6%BF%9F%E5%BD%99%E7%B7%A8/%E6%88%8E%E6%94%BF%E5%85%B8/%E7%AC%AC190%E5%8D%B7' }
      ], disputes: []
    }
  },
  'ming-1423-朱棣第四次北征': {
    event: {
      date: '永乐二十一年七月—十一月',
      title: '朱棣第四次北征，收降也先土干',
      summary: '1423年七月，朱棣再次亲征阿鲁台，分中军、左右哨、左右掖及前锋出师。九月获悉阿鲁台已为瓦剌所败，明军驻师不进；十月也先土干率部来降，受封忠勇王并赐名金忠，朱棣十一月回京。',
      people: ['朱棣', '阿鲁台'],
      places: ['宣府', '西阳河', '上庄堡', '漠北'],
      topics: ['永乐北征', '鞑靼', '也先土干'],
      sourceCount: 2,
      temporal: { start: { year: 1423, month: 7, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1422-yongle-last-north']
    },
    detail: {
      chronology: [
        { marker: '1423年七月戊戌', title: '部署五军出师', text: '朱棣亲征阿鲁台，柳升、陈英领中军，郑亨、孟瑛领左哨，薛禄、谭忠领右哨，张辅、李安领左掖，王通、徐亨领右掖，陈懋领前锋。' },
        { marker: '1423年七月—八月', title: '出京至宣府并整备边隘', text: '皇太子监国后，朱棣自京师出发至宣府，敕居庸关守将停止诸司进奉；八月在军中大阅，并塞黑峪、长安岭等边险。' },
        { marker: '1423年九月', title: '西阳河驻师', text: '军至西阳河后，获悉阿鲁台已为瓦剌击败、部众离散，朱棣令军队驻扎而未再深入追击。' },
        { marker: '1423年十月—十一月', title: '也先土干来降与班师', text: '军至上庄堡时，迤北王子也先土干率部来降，朱棣封其为忠勇王，赐姓名金忠；十月班师，十一月回到京师。' }
      ],
      evidence: [
        { title: '《明史》卷7·成祖三·永乐二十一年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B77' },
        { title: '《钦定古今图书集成》卷135·阿鲁台与永乐二十一年北征', url: 'https://zh.wikisource.org/zh-hans/%E6%AC%BD%E5%AE%9A%E5%8F%A4%E4%BB%8A%E5%9C%96%E6%9B%B8%E9%9B%86%E6%88%90/%E6%96%B9%E8%BC%BF%E5%BD%99%E7%B7%A8/%E9%82%8A%E8%A3%94%E5%85%B8/%E7%AC%AC135%E5%8D%B7' }
      ], disputes: []
    }
  },
  'ming-1424-yongle-death': {
    event: {
      year: 1424,
      date: '永乐二十二年七月辛卯',
      title: '朱棣崩于榆木川',
      summary: '1424年七月辛卯，朱棣在北征班师途中崩于榆木川。此前一日，他在行营中病重，留下传位皇太子的遗命；随军的杨荣、金幼孜与马云等依礼含殓，将梓宫南还，并在军中秘不发丧。',
      people: ['朱棣'],
      places: ['榆木川', '苍崖戍', '双笔峰'],
      topics: ['朱棣', '永乐帝', '崩逝'],
      sourceCount: 2,
      temporal: { start: { year: 1424, month: 7, day: 18, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'day', certainty: 'confirmed' },
      afterEventIds: ['ming-1423-朱棣第四次北征']
    },
    detail: {
      chronology: [
        { marker: '1424年七月十六日', title: '班师途中不豫', text: '朱棣车驾驻苍崖戍时已不豫，命大营五军将士严整部伍、谨慎哨瞭。' },
        { marker: '1424年七月十七日', title: '榆木川遗命传位', text: '车驾到榆木川，朱棣病势加重，遗命传位皇太子，并命丧服礼仪遵照太祖遗制。' },
        { marker: '1424年七月辛卯', title: '朱棣崩逝', text: '朱棣于辛卯日崩。马云等与杨荣、金幼孜议定丧礼，含殓后以龙舆载梓宫，行军所至仍按常仪设御幄、朝夕上食。' },
        { marker: '1424年七月十九日后', title: '遗命南传', text: '杨荣、海寿奉遗命驰赴行在告讣；梓宫自双笔峰、开平一线南还，军中未即公开发丧。' }
      ],
      evidence: [
        { title: '《明史》卷8·仁宗本纪·永乐二十二年七月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B78' },
        { title: '《大明太宗文皇帝实录》卷273·永乐二十二年七月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E6%88%90%E7%A5%96%E6%96%87%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7252' }
      ], disputes: []
    }
  },
  'ming-1425-renxuan': {
    event: {
      year: 1424,
      date: '永乐二十二年八月—洪熙元年六月',
      title: '朱高炽即位与朱瞻基继承',
      summary: '1424年八月，朱高炽受朱棣遗命即位，改明年为洪熙元年，并罢西洋宝船等采办。1425年四月，皇太子朱瞻基奉命往南京居守；五月朱高炽不豫召还，六月朱瞻基至良乡受遗诏、入宫发丧，庚戌即位，改明年为宣德元年。',
      people: ['朱高炽', '朱瞻基'],
      places: ['北京', '南京', '良乡'],
      topics: ['皇位继承', '洪熙', '宣德'],
      sourceCount: 2,
      temporal: { start: { year: 1424, month: null, day: null, leapMonth: null }, end: { year: 1425, month: null, day: null, leapMonth: null }, calendar: 'unknown', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1424-yongle-death']
    },
    detail: {
      chronology: [
        { marker: '1424年八月丁未', title: '朱高炽即位', text: '朱棣遗诏至后，朱高炽即皇帝位，改明年为洪熙元年；同月下令罢西洋宝船、迤西市马及云南、交阯采办。' },
        { marker: '1425年四月', title: '皇太子南京居守', text: '朱高炽命皇太子朱瞻基赴南京居守。五月庚辰朱高炽不豫，以玺书召朱瞻基还京。' },
        { marker: '1425年六月辛丑', title: '朱瞻基受遗诏', text: '朱瞻基还至良乡，受朱高炽遗诏后入宫发丧；至六月庚戌即皇帝位，颁大赦，改明年为宣德元年。' },
        { marker: '1425年七月后', title: '改定后宫与边务命令', text: '朱瞻基尊张氏为皇太后、立胡氏为皇后，并命边将严守备，召还外出采办的中官，罢止所市物。' }
      ],
      evidence: [
        { title: '《明史》卷8·仁宗本纪·永乐二十二年八月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B78' },
        { title: '《明史》卷9·宣宗本纪·洪熙元年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B79' },
        { title: '《大明宣宗章皇帝实录》卷1·洪熙元年六月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E5%AE%A3%E5%AE%97%E7%AB%A0%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7001' }
      ], disputes: []
    }
  },
  'ming-1426-gaoxu': {
    event: {
      year: 1426,
      date: '宣德元年八月壬戌—九月',
      title: '汉王朱高煦起兵，朱瞻基亲征乐安',
      summary: '1426年八月，汉王朱高煦在乐安起兵，联络京师旧功臣与山东卫所，并分置五军。朱瞻基自京师亲征，八月辛巳抵乐安后两次遣书劝降；朱高煦次日出降，朝廷改乐安为武定州，九月将朱高煦禁锢于西内。',
      people: ['朱瞻基', '朱高煦'],
      places: ['北京', '乐安州', '武定州'],
      topics: ['汉王之乱', '藩王', '宣德'],
      sourceCount: 2,
      temporal: { start: { year: 1426, month: 8, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1425-renxuan']
    },
    detail: {
      chronology: [
        { marker: '1426年八月壬戌', title: '朱高煦反于乐安', text: '朱高煦遣枚青等潜至京师约旧功臣为内应，又约山东都指挥靳荣等，分前、后、左、右、中五军，令世子朱瞻坦居守乐安。' },
        { marker: '1426年八月己巳—辛未', title: '朱瞻基决定亲征', text: '朱瞻基命郑王朱瞻埈、襄王朱瞻墡居守，薛禄、吴成领前锋，随后自京师出发。' },
        { marker: '1426年八月辛巳—壬午', title: '乐安受降', text: '朱瞻基到乐安后两次遣书劝降，又以系敕之矢射入城中。朱高煦焚毁兵器与通谋文书，次日由间道出城请罪。' },
        { marker: '1426年八月—九月', title: '处置乐安与同谋者', text: '朝廷赦城中胁从，命薛禄、张本镇抚乐安，改乐安为武定州；九月朱瞻基回京，将朱高煦禁锢西内。' }
      ],
      evidence: [
        { title: '《明史》卷9·宣宗本纪·宣德元年八月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B79' },
        { title: '《明史》卷118·诸王三·汉王高煦', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7118' },
        { title: '《大明宣宗章皇帝实录》卷20·宣德元年八月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E5%AE%A3%E5%AE%97%E7%AB%A0%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7012' }
      ], disputes: []
    }
  },
  'ming-1428-明宣宗平定兀良哈': {
    event: {
      year: 1428,
      date: '宣德三年八月—九月',
      title: '朱瞻基亲征兀良哈于宽河',
      summary: '1428年八月，朱瞻基自将巡边。九月，兀良哈诸部万人入寇会州，朱瞻基在石门驿得报后亲率精骑三千人出喜峰口，至宽河迎击；他亲射敌军前锋，明军两翼并发，兀良哈部众请降，明军俘获其众并斩其渠酋后班师。',
      people: ['朱瞻基'],
      places: ['石门驿', '喜峰口', '会州', '宽河'],
      topics: ['兀良哈', '亲征', '边防'],
      sourceCount: 2,
      temporal: { start: { year: 1428, month: 8, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1426-gaoxu']
    },
    detail: {
      chronology: [
        { marker: '1428年八月丁未', title: '朱瞻基自将巡边', text: '朱瞻基离京巡边，车驾至石门驿附近，喜峰口守将随即驰报兀良哈万余人已入大宁、经会州向宽河推进。' },
        { marker: '1428年九月辛亥', title: '决定以三千精骑先行', text: '诸将请增兵或进击，朱瞻基决定亲率铁骑三千人先出喜峰口，令后续各军继进。' },
        { marker: '1428年九月乙卯', title: '宽河交战', text: '明军至宽河迎击，朱瞻基亲射敌军前锋，毙三人；两翼军同时出击，兀良哈部众望见黄龙旗后下马请降。' },
        { marker: '1428年九月甲子—癸酉', title: '俘获与班师', text: '明军生缚来降部众并斩其渠酋，朱瞻基甲子日班师，癸酉自喜峰口回京。' }
      ],
      evidence: [
        { title: '《明史》卷9·宣宗本纪·宣德三年九月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B79' },
        { title: '《大明宣宗章皇帝实录》卷47·宣德三年九月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E5%AE%A3%E5%AE%97%E7%AB%A0%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7023' }
      ], disputes: []
    }
  },
  'ming-1430-周忱巡抚江南': {
    event: {
      year: 1430,
      date: '宣德五年九月丙午',
      title: '周忱巡抚江南诸府，总督税粮',
      summary: '1430年九月丙午，朱瞻基将越府长史周忱擢为工部右侍郎，命其巡抚南直隶苏州、松江等府县并总督税粮。当时苏州积欠税粮八百万石，周忱到任后询问积逋缘由，推行平米法、改定收粮与转运办法。',
      people: ['周忱'],
      places: ['苏州府', '松江府', '南直隶', '南京'],
      topics: ['巡抚', '税粮', '平米法'],
      sourceCount: 2,
      temporal: { start: { year: 1430, month: 9, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1428-明宣宗平定兀良哈']
    },
    detail: {
      chronology: [
        { marker: '1430年九月丙午', title: '擢任总督税粮', text: '朱瞻基擢越府长史周忱为工部右侍郎，命其总督南直隶苏州、松江等府县税粮，并赐敕要求处置得宜、抚恤人民。' },
        { marker: '到任后', title: '查问苏州积逋', text: '周忱到江南后召父老询问逋税缘由。记录称苏州积逋至八百万石，父老指出豪户不肯加耗，征收负担转由细民承担。' },
        { marker: '巡抚任内', title: '改定收粮与平米法', text: '周忱创平米法，使加耗均出；又请颁铁斛定量，减少粮长名额，在水次置囤、设粮头和囤户，官员监纳。' },
        { marker: '巡抚任内', title: '调整江南漕运', text: '周忱与陈瑄议令民户将粮交兑淮安、瓜洲水次，由漕军北运通州；又把各府支给的禄米、月俸就近支取，节省转输耗费。' }
      ],
      evidence: [
        { title: '《明史》卷9·宣宗本纪·宣德五年九月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B79' },
        { title: '《明史》卷153·宋礼陈瑄周忱传', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7153' },
        { title: '《大明宣宗章皇帝实录》卷70·宣德五年九月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%AF%A6%E9%8C%84/%E5%AE%A3%E5%AE%97%E7%AB%A0%E7%9A%87%E5%B8%9D%E5%AF%A6%E9%8C%84/%E5%8D%B7053' }
      ], disputes: []
    }
  },
  'ming-1435-xuanzong-death': {
    event: {
      year: 1435,
      date: '宣德十年正月辛亥',
      title: '朱瞻基崩于乾清宫，朱祁镇即位',
      summary: '1435年正月辛亥，朱瞻基崩于乾清宫。遗诏命皇太子朱祁镇即皇帝位，并尊皇后张氏为皇太后、孙氏为皇太妃；朱祁镇即位后尊张氏为太皇太后、孙氏为皇太后，改明年为正统元年。',
      people: ['朱瞻基', '朱祁镇'],
      places: ['乾清宫', '北京'],
      topics: ['皇位继承', '宣德', '正统'],
      sourceCount: 1,
      temporal: { start: { year: 1435, month: 1, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1430-周忱巡抚江南']
    },
    detail: {
      chronology: [
        { marker: '1435年正月', title: '朱瞻基病重并立遗命', text: '朱瞻基病重时，命皇太子朱祁镇即皇帝位，并以皇后张氏为皇太后、孙氏为皇太妃。' },
        { marker: '1435年正月辛亥', title: '崩于乾清宫', text: '朱瞻基在乾清宫崩逝，遗诏颁行，朱祁镇继承皇位。' },
        { marker: '朱祁镇即位后', title: '尊崇后妃并改元', text: '朱祁镇尊张氏为太皇太后、孙氏为皇太后；次年改元正统。' }
      ],
      evidence: [
        { title: '《明史》卷9·宣宗本纪·宣德十年正月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B79' },
        { title: '《明史》卷10·英宗本纪·正统元年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B710' }
      ], disputes: []
    }
  },
  'ming-1436-明廷开放银矿': {
    event: {
      year: 1444,
      date: '正统九年闰月戊寅',
      title: '明廷复开福建、浙江银场',
      summary: '1444年闰月戊寅，明廷复开福建、浙江银场。英宗命王质往两浙，福建银场则由当地官员经理；《明史·食货志》记载，两地银课分别定额征解，福建矿场役夫与办矿官员的征敛问题随后引发争讼。',
      people: ['朱祁镇'],
      places: ['福建', '浙江'],
      topics: ['银场', '矿政', '银课'],
      sourceCount: 1,
      temporal: { start: { year: 1444, month: null, day: null, leapMonth: null }, end: null, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1439-邓茂七起义前福建矿乱']
    },
    detail: {
      chronology: [
        { marker: '英宗即位后', title: '先罢银场', text: '英宗即位后，朝廷曾下诏封闭坑穴、撤回办矿官员，福建、浙江银场一度停办。' },
        { marker: '1444年闰月戊寅', title: '复开两地银场', text: '英宗下令复开福建、浙江银场，王质受命经理两浙银场。' },
        { marker: '复开后', title: '核定银课', text: '福建银课定额二万两，浙江银课定额加倍；地方以军民充役开采、煎炼并征解银课。' },
        { marker: '正统年间', title: '矿场诉讼与盗矿并起', text: '《明史》记载，办矿官员侵扰役夫，民间多有诉讼；福安、宝峰等银矿亦先后发生盗矿与聚众事件。' }
      ],
      evidence: [
        { title: '《明史》卷10·英宗本纪·正统九年闰月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B710' },
        { title: '《明史》卷81·食货志五·坑冶', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B781' }
      ], disputes: []
    }
  },
  'ming-1439-邓茂七起义前福建矿乱': {
    event: {
      year: 1442,
      date: '正统七年十二月',
      title: '叶宗留等盗福建宝峰场银冶',
      summary: '1442年十二月，丽水盗陈善恭与庆元人叶宗留合众劫掠福建宝峰场银冶。朝廷命浙江、福建官员捕治；叶宗留此后继续在浙闽边境活动，1444年又劫掠福安银矿，福建参议竺渊在捕治中遇害。',
      people: ['叶宗留'],
      places: ['丽水', '庆元', '福建宝峰场'],
      topics: ['银冶', '盗矿', '浙闽'],
      sourceCount: 2,
      temporal: { start: { year: 1442, month: 12, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1435-xuanzong-death']
    },
    detail: {
      chronology: [
        { marker: '1442年十二月', title: '合众劫掠银冶', text: '丽水盗陈善恭与庆元人叶宗留聚众，劫掠福建宝峰场的银冶。' },
        { marker: '劫矿事闻后', title: '两省官员捕治', text: '朝廷命浙江、福建地方官捕治参与劫矿的人众。' },
        { marker: '1444年七月', title: '叶宗留转劫福安银矿', text: '叶宗留又劫掠福安银矿，杀福建参议竺渊；该案与宝峰场盗矿相接续。' },
      ],
      evidence: [
        { title: '《明史纪事本末》卷31·平浙闽盗·正统七年十二月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B731' },
        { title: '《明史》卷172·王翱传·叶宗留盗矿', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7172' }
      ], disputes: []
    }
  },
  'ming-1441-luchuan': {
    event: {
      year: 1441,
      date: '正统六年正月—十二月',
      title: '蒋贵、王骥大举征麓川，思任发遁孟养',
      summary: '1441年正月，英宗命定西伯蒋贵为平蛮将军，兵部尚书王骥总督军务，征讨麓川思任发。十一月明军攻拔上江寨，十二月攻入麓川，思任发携家属渡江遁往孟养，王骥等班师。',
      people: ['王骥', '思任发'],
      places: ['金齿', '上江寨', '麓川', '孟养'],
      topics: ['麓川', '征讨', '云南'],
      sourceCount: 2,
      temporal: { start: { year: 1441, month: 1, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1435-xuanzong-death']
    },
    detail: {
      chronology: [
        { marker: '1441年正月', title: '任命统帅与督军', text: '英宗以蒋贵为平蛮将军，李安、刘聚为副，王骥总督军务，统兵征讨思任发。' },
        { marker: '1441年十一月', title: '攻拔上江寨', text: '王骥率军进至金齿后分道推进，攻上江寨两日未下，乘大风纵火焚栅，攻破寨垒。' },
        { marker: '1441年十二月', title: '进攻麓川城寨', text: '明军继续向麓川推进，以积薪焚毁城栅；思任发携妻子由间道渡江，逃往孟养。' },
        { marker: '1441年十二月后', title: '班师与封赏', text: '蒋贵、王骥等军班师，朝廷以战功进封蒋贵为定西侯、王骥为靖远伯。' }
      ],
      evidence: [
        { title: '《明史》卷10·英宗本纪·正统六年正月、十一月、十二月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B710' },
        { title: '《明史纪事本末》卷30·麓川之役·正统六年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B730' }
      ], disputes: []
    }
  },
  'ming-1442-王骥三征麓川': {
    event: {
      year: 1443,
      date: '正统八年五月—九年二月',
      title: '王骥、蒋贵再征麓川，追击思机发',
      summary: '1443年五月，英宗复命蒋贵、王骥率军征讨思任发之子思机发。九月思机发请降，1444年二月王骥进击，思机发逃遁；明军俘获其家属后献俘，王骥奉召还京。',
      people: ['王骥', '思机发'],
      places: ['金齿', '腾冲', '麓川', '孟养'],
      topics: ['麓川', '思机发', '征讨'],
      sourceCount: 2,
      temporal: { start: { year: 1443, month: null, day: null, leapMonth: null }, end: { year: 1444, month: null, day: null, leapMonth: null }, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1441-luchuan']
    },
    detail: {
      chronology: [
        { marker: '1443年五月', title: '复命再征', text: '英宗再命蒋贵、王骥统军，征讨思任发之子思机发。' },
        { marker: '1443年九月', title: '思机发请降', text: '思机发向明军请降，明军仍在金齿、腾冲一带部署军队并督促缅甸交出思任发。' },
        { marker: '1444年二月', title: '进击思机发', text: '王骥进军击走思机发，俘获其家属后献俘，朝廷召王骥还京。' },
      ],
      evidence: [
        { title: '《明史》卷10·英宗本纪·正统八年五月、九年二月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B710' },
        { title: '《明史纪事本末》卷30·麓川之役·正统七年至九年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B730' }
      ], disputes: []
    }
  },
  'ming-1445-明朝与瓦剌贸易': {
    event: {
      year: 1445,
      date: '正统十年',
      title: '瓦剌遣使入明朝贡',
      summary: '1445年，瓦剌遣使入明朝贡。《明史·英宗本纪》将瓦剌列入正统十年入贡诸部；同年纪事还列有琉球、安南、乌斯藏等地使节入贡，瓦剌使节与各部使节同见于该年朝贡记录。',
      people: ['朱祁镇'],
      places: ['北京'],
      topics: ['瓦剌', '朝贡', '使节'],
      sourceCount: 1,
      temporal: { start: { year: 1445, month: null, day: null, leapMonth: null }, end: null, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1436-明廷开放银矿']
    },
    detail: {
      chronology: [
        { marker: '1445年', title: '瓦剌入贡', text: '《明史·英宗本纪》在正统十年年末纪事中，将瓦剌列入当年入贡诸部。' },
        { marker: '1445年', title: '与其他入贡使节并列', text: '正统十年纪事同时列有琉球、安南、乌斯藏等地入贡，瓦剌使节列在其中。' }
      ],
      evidence: [
        { title: '《明史》卷10·英宗本纪·正统十年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B710' }
      ], disputes: []
    }
  },
  'ming-1447-叶宗留起义': {
    event: {
      year: 1447,
      date: '正统十二年二月—九月',
      title: '叶宗留聚众劫掠闽浙州县',
      summary: '1447年二月，叶宗留聚众盗掘少阳坑；九月转至云山、政和等地继续掘矿，随后劫掠政和村落。其众回到庆元后增至千余人，并由浦城劫建阳、建宁，截断车盘岭一带道路。',
      people: ['叶宗留'],
      places: ['少阳坑', '政和', '庆元', '浦城', '建宁'],
      topics: ['叶宗留', '盗矿', '浙闽'],
      sourceCount: 2,
      temporal: { start: { year: 1447, month: null, day: null, leapMonth: null }, end: { year: 1447, month: null, day: null, leapMonth: null }, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1439-邓茂七起义前福建矿乱']
    },
    detail: {
      chronology: [
        { marker: '1447年二月', title: '盗掘少阳坑', text: '叶宗留聚众盗掘少阳坑，数月所得甚少后弃坑离去。' },
        { marker: '1447年九月', title: '转掘云山、少亭坑', text: '叶宗留率众至云山遍掘坑场，又往政和盗掘少亭坑，皆不能满足其众所需。' },
        { marker: '1447年九月后', title: '劫掠政和并召集人众', text: '叶宗留转而劫掠政和县及村落，回庆元后号召得千余人，并召叶七训练武艺。' },
        { marker: '1447年末', title: '进入建阳、建宁', text: '其众由浦城劫建阳，继而劫掠建宁，分兵截车盘岭，铅山一带行旅受阻。' }
      ],
      evidence: [
        { title: '《明史纪事本末》卷31·平浙闽盗·正统十二年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B731' },
        { title: '《明史》卷172·王翱传·叶宗留与陈鉴胡', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B7172' }
      ], disputes: []
    }
  },
  'ming-1448-deng-maoqi': {
    event: {
      year: 1448,
      date: '正统十三年四月—十四年二月',
      title: '邓茂七起事，明军于延平击杀',
      summary: '1448年，邓茂七在福建起事，自称闽王，先后攻掠上杭、汀州、光泽、邵武、顺昌等地；明廷命刘聚等统军征讨。1449年二月，御史丁瑄与指挥刘福在延平击杀邓茂七。',
      people: ['邓茂七'],
      places: ['沙县', '上杭', '汀州', '延平'],
      topics: ['邓茂七', '福建民变', '征讨'],
      sourceCount: 2,
      temporal: { start: { year: 1448, month: null, day: null, leapMonth: null }, end: { year: 1449, month: null, day: null, leapMonth: null }, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1447-叶宗留起义']
    },
    detail: {
      chronology: [
        { marker: '1448年四月', title: '在福建举兵', text: '邓茂七在福建举兵，自称闽王；明廷命刘聚为总兵、陈荣为副总兵，并令陈诏、刘德新、张楷等统军监军。' },
        { marker: '起事初期', title: '攻上杭、汀州', text: '邓茂七与陈正景率众劫掠上杭，继而攻汀州；陈正景被擒后，邓茂七仍继续聚众。' },
        { marker: '1448年', title: '进入邵武、顺昌一带', text: '邓茂七据杉关、劫商旅，攻掠光泽后顺流至邵武、顺昌；尤溪炉主蒋福成又与其部众相合。' },
        { marker: '1449年二月丁巳', title: '延平被杀', text: '御史丁瑄与指挥刘福在延平击杀邓茂七，明廷随后继续处置福建各地余众。' }
      ],
      evidence: [
        { title: '《明史》卷10·英宗本纪·正统十三年八月、十四年二月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B710' },
        { title: '《明史纪事本末》卷31·平浙闽盗·正统十三年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B731' }
      ], disputes: []
    }
  },
  'ming-1449-beijing-defense': {
    event: {
      year: 1449,
      date: '正统十四年八月—十月',
      title: '朱祁钰即位，于谦等守卫北京',
      summary: '1449年八月土木败讯传至北京后，皇太后命郕王朱祁钰监国；九月朱祁钰即位，尊朱祁镇为太上皇帝。十月于谦提督诸营，石亨等分守九门；也先军抵北京城下，于谦、石亨等在城下交战，瓦剌军随后退走。',
      people: ['朱祁钰', '于谦'],
      places: ['北京', '紫荆关', '彰义门'],
      topics: ['北京保卫', '朱祁钰', '于谦'],
      sourceCount: 2,
      temporal: { start: { year: 1449, month: 8, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' },
      afterEventIds: ['ming-1449-tumu']
    },
    detail: {
      chronology: [
        { marker: '1449年八月乙丑', title: '郕王监国', text: '土木败讯传至北京后，皇太后命郕王朱祁钰监国，立朱见深为皇太子，并调各地军队、军器入卫。' },
        { marker: '1449年九月癸未', title: '朱祁钰即位', text: '朱祁钰即皇帝位，遥尊朱祁镇为太上皇帝；于谦升任兵部尚书，主持京师军务。' },
        { marker: '1449年十月', title: '分守九门', text: '也先拥朱祁镇至大同后，于谦提督诸营，石亨与诸将分守北京九门；紫荆关失守后，北京戒严。' },
        { marker: '1449年十月戊午—壬戌', title: '城下交战与瓦剌退兵', text: '也先军抵北京城下，高礼、毛福寿在彰义门交战；于谦、石亨等继与瓦剌军交战，壬戌瓦剌军退走。' }
      ],
      evidence: [
        { title: '《明史》卷11·景帝本纪·正统十四年八月、九月、十月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B711' },
        { title: '《明史纪事本末》卷33·景帝登极守御·正统十四年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B733' }
      ], disputes: []
    }
  },
  'ming-1449-tumu': {
    event: {
      year: 1449,
      date: '正统十四年七月—八月壬戌',
      title: '土木堡战败，朱祁镇被俘',
      summary: '1449年七月，瓦剌也先入寇大同，英宗朱祁镇下诏亲征。八月大军自大同撤回，至宣府、土木一线遭瓦剌军追击；壬戌明军溃败，多名勋臣与文武官死于战场，朱祁镇被俘。',
      people: ['朱祁镇', '王振'],
      places: ['大同', '宣府', '土木堡'],
      topics: ['土木之变', '瓦剌', '亲征'],
      sourceCount: 2,
      temporal: { start: { year: 1449, month: null, day: null, leapMonth: null }, end: { year: 1449, month: null, day: null, leapMonth: null }, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' },
      afterEventIds: ['ming-1445-明朝与瓦剌贸易']
    },
    detail: {
      chronology: [
        { marker: '1449年七月己丑—甲午', title: '也先入寇与亲征出京', text: '也先入寇大同，英宗下诏亲征；郕王朱祁钰居守，英宗自北京出发，经龙虎台、居庸关至宣府。' },
        { marker: '1449年八月戊申—庚戌', title: '抵大同后撤军', text: '英宗抵大同后，镇守太监郭敬进谏，朝廷议定撤军；大军自大同返回，八月初至宣府。' },
        { marker: '1449年八月庚申—辛酉', title: '鹞儿岭失利并至土木', text: '瓦剌军追至，吴克忠、吴克勤战死；朱勇等救援至鹞儿岭遇伏，军队覆没。明军随后至土木，被瓦剌军包围。' },
        { marker: '1449年八月壬戌', title: '军队溃败，英宗被俘', text: '土木军队溃败，张辅、鄺埜、王佐、曹鼐等官员战死，朱祁镇被瓦剌军俘获。' }
      ],
      evidence: [
        { title: '《明史》卷10·英宗本纪·正统十四年七月、八月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B710' },
        { title: '《明史纪事本末》卷32·土木之变·正统十四年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B732' }
      ], disputes: []
    }
  },
  'ming-1450-beijing-defense-aftermath': { event: { year: 1450, date: '景泰元年八月丙戌', title: '朱祁镇返京，入居南宫', summary: '1450年八月，瓦剌准许朱祁镇返回。朱祁镇自瓦剌出发后，明廷遣商辂至居庸关迎接；丙戌朱祁镇抵北京，朱祁钰在东安门迎见，朱祁镇随即入居南宫。', people: ['朱祁镇', '朱祁钰'], places: ['居庸关', '东安门', '南宫'], topics: ['英宗归还', '南宫', '景泰'], sourceCount: 2, temporal: { start: { year: 1450, month: 8, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' }, afterEventIds: ['ming-1449-beijing-defense'] }, detail: { chronology: [{ marker: '1450年', title: '杨善至瓦剌', text: '杨善到瓦剌后，也先同意朱祁镇归还。' }, { marker: '1450年八月癸酉', title: '朱祁镇离开瓦剌', text: '朱祁镇自瓦剌出发，明廷遣侍读商辂至居庸关迎接。' }, { marker: '1450年八月丙戌', title: '抵北京入南宫', text: '朱祁镇抵北京，朱祁钰在东安门迎见，朱祁镇入居南宫。' }], evidence: [{ title: '《明史》卷11·景帝本纪·景泰元年八月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B711' }, { title: '《明史纪事本末》卷33·景帝登极守御·景泰元年八月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B733' }], disputes: [] } },
  'ming-1450-明朝赎回英宗': { event: { year: 1450, date: '景泰元年八月', title: '杨善奉使瓦剌，迎朱祁镇还京', summary: '1450年，明廷遣杨善出使瓦剌。杨善至瓦剌后，也先答允朱祁镇归还；八月朱祁镇离开瓦剌，商辂在居庸关迎接，朱祁镇抵北京后入居南宫。', people: ['朱祁镇'], places: ['瓦剌', '居庸关', '北京'], topics: ['杨善', '瓦剌', '英宗归还'], sourceCount: 2, temporal: { start: { year: 1450, month: null, day: null, leapMonth: null }, end: null, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' }, afterEventIds: ['ming-1449-beijing-defense'] }, detail: { chronology: [{ marker: '1450年', title: '遣杨善出使', text: '明廷遣杨善赴瓦剌交涉朱祁镇归还事宜。' }, { marker: '1450年', title: '也先应允归还', text: '杨善抵瓦剌后，也先答允朱祁镇归还。' }, { marker: '1450年八月', title: '居庸关迎接', text: '朱祁镇离开瓦剌，商辂奉命至居庸关迎接，随后抵达北京。' }], evidence: [{ title: '《明史》卷11·景帝本纪·景泰元年八月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B711' }, { title: '《明史纪事本末》卷33·景帝登极守御·景泰元年', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B733' }], disputes: [] } },
  'ming-1452-景帝易储': { event: { year: 1452, date: '景泰三年五月甲午', title: '朱祁钰废朱见深，立朱见济为皇太子', summary: '1452年五月甲午，朱祁钰废皇太子朱见深为沂王，立其子朱见济为皇太子；同日废汪皇后、立朱见济之母杭氏为皇后，并封朱祁镇诸子为王。', people: ['朱祁钰'], places: ['北京'], topics: ['易储', '朱见深', '朱见济'], sourceCount: 2, temporal: { start: { year: 1452, month: 5, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' }, afterEventIds: ['ming-1450-beijing-defense-aftermath'] }, detail: { chronology: [{ marker: '1452年五月甲午', title: '废朱见深为沂王', text: '朱祁钰下令废皇太子朱见深为沂王。' }, { marker: '同日', title: '立朱见济为皇太子', text: '朱祁钰立其子朱见济为皇太子。' }, { marker: '同日', title: '改立皇后并封诸王', text: '朝廷废汪皇后，立杭氏为皇后，并封朱祁镇之子朱见清、朱见淳为王。' }], evidence: [{ title: '《明史》卷11·景帝本纪·景泰三年五月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B711' }, { title: '《明史纪事本末》卷35·南宫复辟·易储附', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B735' }], disputes: [] } },
  'ming-1455-苗民起义': { event: { year: 1455, date: '景泰六年十一月', title: '方瑛受命征讨湖广苗民', summary: '1455年十一月，景帝以南和伯方瑛为平蛮将军、总兵官，征讨湖广苗民。方瑛于景泰七年十二月大破苗军；天顺元年二月又与石璞在湖广击破苗军。', people: [], places: ['湖广'], topics: ['苗民', '方瑛', '征讨'], sourceCount: 1, temporal: { start: { year: 1455, month: 11, day: null, leapMonth: false }, end: { year: 1457, month: null, day: null, leapMonth: null }, calendar: 'chinese-lunisolar', precision: 'year', certainty: 'confirmed' }, afterEventIds: ['ming-1452-景帝易储'] }, detail: { chronology: [{ marker: '1455年十一月乙亥', title: '任命方瑛', text: '景帝任方瑛为平蛮将军、总兵官，征讨湖广苗民。' }, { marker: '1456年十二月己亥', title: '方瑛大破苗军', text: '方瑛在湖广大破苗军。' }, { marker: '1457年二月戊午', title: '继续征讨', text: '方瑛与石璞继续在湖广击破苗军。' }], evidence: [{ title: '《明史》卷11·景帝本纪·景泰六年十一月、七年十二月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B711' }, { title: '《明史》卷12·英宗本纪·天顺元年二月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B712' }], disputes: [] } },
  'ming-1457-duomen': { event: { year: 1457, date: '景泰八年正月壬午—丁亥', title: '石亨、徐有贞等迎朱祁镇复位', summary: '1457年正月壬午，石亨、徐有贞等迎朱祁镇复位，朱祁镇当日于奉天殿即位，改元天顺。复位后，于谦、王文被下锦衣卫狱；丁亥二人被杀，家产被籍没。', people: ['朱祁镇', '于谦'], places: ['南宫', '奉天殿', '北京'], topics: ['夺门', '复辟', '于谦'], sourceCount: 2, temporal: { start: { year: 1457, month: 1, day: null, leapMonth: false }, end: null, calendar: 'chinese-lunisolar', precision: 'month', certainty: 'confirmed' }, afterEventIds: ['ming-1452-景帝易储'] }, detail: { chronology: [{ marker: '1457年正月壬午', title: '迎上皇复位', text: '石亨、徐有贞等迎朱祁镇复位，朱祁镇在奉天殿即位。' }, { marker: '1457年正月丙戌', title: '改元天顺并论功', text: '朝廷大赦，改景泰八年为天顺元年，并封赏参与迎复的人众。' }, { marker: '1457年正月丁亥', title: '杀于谦、王文', text: '于谦、王文被杀，家产被籍没。' }], evidence: [{ title: '《明史》卷12·英宗本纪·天顺元年正月', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2/%E5%8D%B712' }, { title: '《明史纪事本末》卷35·南宫复辟', url: 'https://zh.wikisource.org/zh-hans/%E6%98%8E%E5%8F%B2%E7%B4%80%E4%BA%8B%E6%9C%AC%E6%9C%AB/%E5%8D%B735' }], disputes: [] } }
};

const processReplacements = {
  'ming-1449-tumu': {
    title: '土木之变：亲征、撤军与英宗被俘',
    span: '正统十四年七月—八月（1449）',
    overview: '也先入寇大同后，英宗亲征；大军抵大同后撤回，瓦剌军在宣府、鹞儿岭一线追击。明军至土木被围，八月壬戌溃败，英宗被俘。',
    steps: [
      ['1449年七月己丑—甲午', '也先入寇，英宗亲征出京', '也先入寇大同后，英宗下诏亲征，命郕王朱祁钰居守。七月甲午，英宗自北京出发，随后经龙虎台、居庸关抵宣府。'],
      ['1449年七月', '大军抵宣府、阳和', '英宗至宣府后，群臣多次请求驻跸未获准许；军队继续向阳和推进。'],
      ['1449年八月戊申—庚戌', '抵大同后下令撤军', '英宗到大同后，镇守太监郭敬进谏，朝廷议定撤军。八月庚戌，明军由大同返还。'],
      ['1449年八月庚申—辛酉', '鹞儿岭失利并至土木', '瓦剌军追至，吴克忠、吴克勤战死；朱勇等救援至鹞儿岭遇伏，军队覆没。明军到土木后被围。'],
      ['1449年八月壬戌', '土木溃败，英宗被俘', '明军在土木溃败，张辅、鄺埜、王佐、曹鼐等官员战死，英宗朱祁镇被瓦剌军俘获。'],
      ['1449年八月甲子—乙丑', '败讯抵京，郕王监国', '北京获知败讯后，群臣聚哭于朝；皇太后命郕王朱祁钰监国，京师转入守御部署。']
    ]
  },
  'ming-1449-beijing-defense': {
    title: '北京保卫：监国、即位与城下交战',
    span: '正统十四年八月—十一月（1449）',
    overview: '土木败讯传至北京后，郕王朱祁钰监国并即位；于谦统领京师防务，石亨等分守九门。也先军抵城下后交战，十月退兵，明廷继续修治沿边关隘。',
    steps: [
      ['1449年八月乙丑', '郕王监国并调兵入卫', '皇太后命郕王朱祁钰监国，立朱见深为皇太子；朝廷将通州粮运入北京，征调各地军队与南京军器入卫。'],
      ['1449年八月', '于谦掌兵部，整饬京师军务', '于谦由兵部侍郎升为尚书，石亨总领京营兵；朝廷命陈鎰抚安畿内军民，并处置王振家产。'],
      ['1449年九月癸未', '朱祁钰即位', '朱祁钰即皇帝位，遥尊朱祁镇为太上皇帝；朝廷随后遣员募兵，并令孙祥、罗通守紫荆、居庸关。'],
      ['1449年十月丙辰', '紫荆关失守，北京戒严', '也先拥朱祁镇至大同后，诸王勤王；于谦提督诸营，石亨及诸将分守九门。紫荆关失守后，北京戒严。'],
      ['1449年十月戊午—壬戌', '城下交战，瓦剌退兵', '也先军抵北京城下，高礼、毛福寿在彰义门交战；于谦、石亨等继与瓦剌军交战，壬戌瓦剌军退走。'],
      ['1449年十一月', '修治沿边关隘', '瓦剌军退走后，明廷下令修治沿边关隘，并继续整编京营兵。']
    ]
  }
};

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);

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

function personName(person) {
  return person?.profile?.name ?? person?.name ?? '';
}

function findPerson(people, name) {
  const pair = Object.entries(people).find(([, person]) => personName(person) === name);
  if (!pair) throw new Error(`人物分片缺少 ${name}`);
  return pair;
}

function distinctWorkCount(evidence) {
  return new Set(evidence.map((item) => item.title.replace(/卷\d+.*$/u, '').replace(/[··].*$/u, '').trim())).size;
}

function targetAudit(events, details, people) {
  const failures = [];
  const metrics = Object.fromEntries(TARGET_IDS.map((id) => [id, {
    summaryShort: 0,
    placeholderEvidence: 0,
    exactRepeat: 0,
    banned: 0,
    sourceCountMismatch: 0,
    storyOutOfSync: 0
  }]));

  for (const id of TARGET_IDS) {
    const event = events.find((item) => item.id === id);
    const detail = details[id];
    const result = metrics[id];
    if (!event || !detail) {
      failures.push(`${id}: 缺少事件或详情`);
      continue;
    }
    if (event.summary.length < 50 || event.summary.length > 180) result.summaryShort += 1;
    const body = detail.chronology.map((item) => item.text).join('');
    if (PLACEHOLDER.test(JSON.stringify(detail.evidence))) result.placeholderEvidence += 1;
    if (BANNED.test(event.summary) || BANNED.test(body)) result.banned += 1;
    if (body === event.summary || detail.chronology.some((item) => item.text === event.summary)) result.exactRepeat += 1;
    if (detail.chronology.length < 2 || detail.chronology.length > 6) failures.push(`${id}: chronology 步数不在 2—6`);
    if (event.sourceCount !== distinctWorkCount(detail.evidence)) result.sourceCountMismatch += 1;
    if (!detail.evidence.every((item) => /^https:\/\/zh\.wikisource\.org\//u.test(item.url) && /卷\d+/u.test(item.title))) {
      failures.push(`${id}: 未使用可定位的维基文库具体卷 URL`);
    }
    for (const name of event.people) {
      const [, person] = findPerson(people, name);
      const story = (person.story || []).find((item) => item.id === id);
      if (JSON.stringify(story) !== JSON.stringify(projectStory(event))) result.storyOutOfSync += 1;
    }
    for (const [key, count] of Object.entries(result)) if (count !== 0) failures.push(`${id}: ${key}=${count}`);
  }
  for (const id of REMOVED_IDS) {
    const hasEvent = events.some((event) => event.id === id);
    const hasDetail = Object.hasOwn(details, id);
    const hasStory = Object.values(people).some((person) => (person.story || []).some((item) => item.id === id));
    const hasReference = events.some((event) => (event.afterEventIds || []).includes(id));
    if (hasEvent || hasDetail || hasStory || hasReference) failures.push(`${id}: 重复郭桓案记录未完全清理`);
  }
  return { metrics, failures };
}

let [events, details, people] = await Promise.all([
  readJson(path.join(MING_ROOT, 'events.json')),
  readJson(path.join(MING_ROOT, 'details.json')),
  readJson(path.join(MING_ROOT, 'people.json'))
]);

if (WRITE) {
  events = events.filter((event) => !REMOVED_IDS.includes(event.id));
  for (const id of REMOVED_IDS) delete details[id];
  for (const event of events) {
    event.afterEventIds = (event.afterEventIds || []).filter((id) => !REMOVED_IDS.includes(id));
  }

  if (!Object.values(people).some((person) => personName(person) === '陈诚')) {
    people['chen-cheng'] = {
      profile: {
        id: 'chen-cheng', name: '陈诚', period: '明代', identity: '行人司行人 · 西域使者',
        bio: '永乐十二年自肃州卫出使哈烈等西域诸国，著有《西域行程记》。',
        arc: '以行程记录保存明初西域使节所经道路与见闻。'
      },
      detail: {
        id: 'chen-cheng', lifespan: '明初活动期', origin: '明代使节，出使路线自肃州卫西行。',
        roles: ['行人司行人', '西域使者'],
        lifeStages: [{ years: '1414—1415', title: '出使西域', text: '与同行使者由肃州卫出使哈烈、撒马儿罕等地。' }],
        legacy: '《西域行程记》保存此次使程的逐日记录。',
        sourceNote: '《西域行程记》卷1；《钦定古今图书集成》卷86。'
      },
      story: [], processActions: [], connections: []
    };
  }

  const [, zhuGaochi] = findPerson(people, '朱高炽');
  zhuGaochi.profile = {
    id: zhuGaochi.profile.id,
    name: '朱高炽', period: '明代', identity: '明仁宗',
    bio: '朱棣长子，1424年即位，年号洪熙。',
    arc: '在洪熙元年完成由永乐朝向宣德朝的继承。'
  };
  zhuGaochi.detail = {
    id: zhuGaochi.profile.id, lifespan: '1378—1425', origin: '朱棣长子，永乐二年立为皇太子。',
    roles: ['皇太子', '明仁宗'],
    lifeStages: [
      { years: '1404—1424', title: '东宫监国', text: '永乐年间多次奉命监国，裁决庶政。' },
      { years: '1424—1425', title: '洪熙即位', text: '朱棣崩后即位，改元洪熙。' }
    ],
    legacy: '洪熙元年完成皇位继承并立朱瞻基为皇太子。',
    sourceNote: '《明史》卷8；《大明宣宗章皇帝实录》卷1。'
  };

  if (!Object.values(people).some((person) => personName(person) === '朱高煦')) {
    people['zhu-gaoxu'] = {
      profile: {
        id: 'zhu-gaoxu', name: '朱高煦', period: '明代', identity: '汉王',
        bio: '朱棣次子，封汉王，居乐安。',
        arc: '宣德元年在乐安起兵后出降。'
      },
      detail: {
        id: 'zhu-gaoxu', lifespan: '明初活动期', origin: '朱棣次子，靖难时从军，后封汉王。',
        roles: ['汉王'],
        lifeStages: [
          { years: '1417', title: '徙封乐安', text: '由青州改封乐安州。' },
          { years: '1426', title: '乐安起兵', text: '宣德元年八月起兵，后向朱瞻基出降。' }
        ],
        legacy: '其乐安起兵案见于《明史》诸王传与宣宗实录。',
        sourceNote: '《明史》卷118；《大明宣宗章皇帝实录》卷20。'
      },
      story: [], processActions: [], connections: []
    };
  }

  if (!Object.values(people).some((person) => personName(person) === '周忱')) {
    people['zhou-chen'] = {
      profile: {
        id: 'zhou-chen', name: '周忱', period: '明代', identity: '工部右侍郎 · 江南巡抚',
        bio: '宣德五年任工部右侍郎，巡抚江南诸府并总督税粮。',
        arc: '在江南税粮、仓储与漕运事务中任职。'
      },
      detail: {
        id: 'zhou-chen', lifespan: '明初至正统间活动', origin: '江西吉水人，永乐二年进士。',
        roles: ['越府长史', '工部右侍郎', '江南巡抚'],
        lifeStages: [
          { years: '1404', title: '进士入仕', text: '永乐二年进士，后任刑部主事、员外郎。' },
          { years: '1430', title: '巡抚江南', text: '擢工部右侍郎，总督南直隶苏松等府税粮。' }
        ],
        legacy: '《明史》记其巡抚江南时的平米法、收粮与漕运措施。',
        sourceNote: '《明史》卷153；《大明宣宗章皇帝实录》卷70。'
      },
      story: [], processActions: [], connections: []
    };
  }

  if (!Object.values(people).some((person) => personName(person) === '叶宗留')) {
    people['ye-zongliu'] = {
      profile: {
        id: 'ye-zongliu', name: '叶宗留', period: '明代', identity: '庆元矿徒首领',
        bio: '正统七年参与劫掠福建宝峰场银冶，后又劫掠福安银矿。',
        arc: '在浙闽边境的盗矿与聚众活动见于正统年间记录。'
      },
      detail: {
        id: 'ye-zongliu', lifespan: '明中期活动', origin: '庆元人。',
        roles: ['矿徒首领'],
        lifeStages: [
          { years: '1442', title: '劫掠宝峰场银冶', text: '与陈善恭等聚众劫掠福建宝峰场银冶。' },
          { years: '1444', title: '劫福安银矿', text: '劫掠福安银矿，福建参议竺渊在捕治中遇害。' }
        ],
        legacy: '正统年间浙闽银矿盗案的参与者。',
        sourceNote: '《明史纪事本末》卷31；《明史》卷172。'
      },
      story: [], processActions: [], connections: []
    };
  }

  if (!Object.values(people).some((person) => personName(person) === '思机发')) {
    people['si-jifa'] = {
      profile: {
        id: 'si-jifa', name: '思机发', period: '明代', identity: '麓川首领',
        bio: '思任发之子，正统八年至九年间为明军征讨对象。',
        arc: '在父亲遁往孟养后继续据地活动。'
      },
      detail: {
        id: 'si-jifa', lifespan: '明中期活动', origin: '麓川思氏。',
        roles: ['麓川首领'],
        lifeStages: [
          { years: '1443—1444', title: '再征麓川', text: '蒋贵、王骥再征，思机发请降后复遁；其家属被明军俘获。' },
          { years: '1448', title: '孟养再起', text: '正统十三年仍据孟养活动，王骥第三次征讨。' }
        ],
        legacy: '其活动见于麓川征讨的续篇记录。',
        sourceNote: '《明史》卷10；《明史纪事本末》卷30。'
      },
      story: [], processActions: [], connections: []
    };
  }

  for (const id of TARGET_IDS) {
    const event = events.find((item) => item.id === id);
    if (!event) throw new Error(`events.json 缺少 ${id}`);
    Object.assign(event, replacements[id].event);
    details[id] = { id, ...replacements[id].detail };
  }
  const miaominEvent = events.find((item) => item.id === 'ming-1455-苗民起义');
  if (miaominEvent) {
    miaominEvent.temporal.start.month = null;
    miaominEvent.temporal.start.leapMonth = null;
  }

  const decisionsPath = path.join(SITE_ROOT, 'scripts', 'event-identity-decisions.json');
  const decisions = await readJson(decisionsPath);
  const duplicateDecision = {
    canonicalId: 'ming-1426-gaoxu',
    removedId: 'ming-1426-le-an-surrender-of-han-king',
    reason: '两条均记1426年朱高煦在乐安起兵、朱瞻基自北京亲征并使其出降的同一发生；时间、主体、核心行动、乐安这一行动地点及禁锢高煦的直接结果一致，保留卷页史料与过程记录完整的规范化事件。'
  };
  decisions.sameOccurrence = (decisions.sameOccurrence || []).filter((item) => item.removedId !== duplicateDecision.removedId);
  decisions.sameOccurrence.push(duplicateDecision);

  const changedIds = new Set([...TARGET_IDS, ...REMOVED_IDS]);
  for (const person of Object.values(people)) {
    person.story = (person.story || []).filter((item) => !changedIds.has(item.id));
  }

  for (const id of TARGET_IDS) {
    const event = events.find((item) => item.id === id);
    for (const name of event.people) {
      const [, person] = findPerson(people, name);
      person.story.push(projectStory(event));
      person.story.sort((left, right) => left.year - right.year || left.id.localeCompare(right.id));
    }
  }

  const profileProjection = {
    '朱元璋': ['明军分道北伐，击破扩廓帖木儿部', 'ming-1370-liaobei'],
    '徐达': ['明军分道北伐，击破扩廓帖木儿部', 'ming-1370-liaobei'],
    '汤和': ['明军两路入蜀，明昇降', 'ming-1371-明军入川'],
    '明升': ['明军两路入蜀，明昇降', 'ming-1371-明军入川']
  };
  for (const [name, [title, id]] of Object.entries(profileProjection)) {
    const [, person] = findPerson(people, name);
    person.profile.bio = `${name}，参与「${title}」等事件。`;
    person.profile.arc = `参与${id}等事件。`;
    if (person.detail) person.detail.legacy = `参与${id}等事件。`;
  }

  const namesForConnections = new Set([
    '朱元璋', '徐达', '汤和', '傅友德', '明升', '蓝玉', '沐英', '朱允炆', '朱棣', '张辅', '郑和'
  ]);
  for (const leftName of namesForConnections) {
    const [leftId, left] = findPerson(people, leftName);
    for (const rightName of namesForConnections) {
      if (leftName === rightName) continue;
      const [rightId] = findPerson(people, rightName);
      const sharedCount = events.filter((event) => event.people.includes(leftName) && event.people.includes(rightName)).length;
      left.connections = (left.connections || []).filter((item) => item.personId !== rightId);
      if (sharedCount) left.connections.push({ personId: rightId, count: sharedCount });
    }
  }

  await Promise.all([
    writeJson(path.join(MING_ROOT, 'events.json'), events),
    writeJson(path.join(MING_ROOT, 'details.json'), details),
    writeJson(path.join(MING_ROOT, 'people.json'), people),
    writeJson(decisionsPath, decisions)
  ]);
}

if (VERIFY) {
  const current = WRITE ? [events, details, people] : await Promise.all([
    readJson(path.join(MING_ROOT, 'events.json')),
    readJson(path.join(MING_ROOT, 'details.json')),
    readJson(path.join(MING_ROOT, 'people.json'))
  ]);
  const report = targetAudit(...current);
  console.log(JSON.stringify(report, null, 2));
  if (report.failures.length) process.exitCode = 1;
}
