/* 两套皮肤的文案。布局与交互共用，只换这里的词和 art 里的图。 */
(function (root) {
  'use strict';
  var SA = root.SA;

  SA.text = {
    tide: {
      skinName: 'A · 潮汐邮站',
      title: '潮汐邮站',
      tagline: '断潮后的群岛，只剩这座邮站还能调度补给。',
      intro: '你和另外三户守站人每天领站务津贴，用站币密封出价，依次从渡船卸下的补给篓里挑一篓带回。留够水、粮、炭才熬得过夜；值夜灯全熄就得离岛。',
      res: {
        water: { s: '水', full: '净水壶' },
        food: { s: '口粮', full: '燕麦饼' },
        fuel: { s: '燃料', full: '炉芯炭' }
      },
      money: '站币', unit: '块',
      life: '生命值', lifeUnit: '盏',
      pack: '补给篓', packShort: '篓',
      market: '救急摊', marketSub: '傍晚小摊每人只匀一份急用物资',
      card: '潮报', deck: '潮报牌',
      weather: { sunny: '晴', water: '干咸风', food: '大浪', fuel: '冷雾', late: '双重潮警' },
      weatherWhy: {
        sunny: '风平浪静，三类各要 1 份。',
        water: '干咸风吹了一整天，今晚多要一壶水。',
        food: '大浪逼着大家绕行，多耗一份口粮。',
        fuel: '冷雾压着烟囱，多烧一份炭。',
        late: '补给船要绕礁：每晚两类各多要 1 份，共 5 份。'
      },
      lateShort: '第 18 天起',
      bidTag: '纸签', sealVerb: '封存',
      pickVerb: '挑篓',
      discardBack: '收回渡船',
      out: { title: '第 {n} 晚退出守站', line: '值夜灯全熄，后方的小船把你接走了。', verb: '退场' },
      win: { token: '黄铜钥匙', line: '{name} 守住了邮站，接过黄铜钥匙。', short: '守住邮站' },
      people: {
        you: { name: '你', trait: '', job: '守站人', desc: '戴一顶还没别站徽的站务帽。' },
        careful: { name: '芮芽', trait: '谨慎', job: '修伞匠', desc: '戴宽沿油布帽，抱着合起的伞，先看今晚缺什么。' },
        future: { name: '岚尺', trait: '远见', job: '测潮员', desc: '穿深蓝高领衣，习惯先摊开明晚的潮表。' },
        bold: { name: '石响', trait: '争先', job: '摇橹手', desc: '穿珊瑚色救生背心，遇到好篓就想先抢。' }
      },
      nightTitle: '夜里值守结算',
      homeCta: '开始守站'
    },
    snow: {
      skinName: 'B · 雪落山谷',
      title: '雪落山谷',
      tagline: '大雪封山，镇上只剩杂货铺后门还在分货。',
      intro: '你和三户邻居每天领一点工钱，用铜币秘密出价，按顺序从杂货铺后门挑一只货箱带回家。留够井水、黑麦面包和柴才熬得过夜；小火苗全灭就只能坐雪橇下山。',
      res: {
        water: { s: '水', full: '一桶井水' },
        food: { s: '口粮', full: '黑麦面包' },
        fuel: { s: '燃料', full: '一捆柴' }
      },
      money: '铜币', unit: '块',
      life: '生命值', lifeUnit: '颗',
      pack: '货箱', packShort: '箱',
      market: '杂货铺后门', marketSub: '掌柜傍晚只肯匀一份急用的',
      card: '天气牌', deck: '天气牌',
      weather: { sunny: '晴', water: '干冷', food: '暴雪', fuel: '寒潮', late: '深冬' },
      weatherWhy: {
        sunny: '难得的晴天，三类各要 1 份。',
        water: '干冷天井口结冰，今晚多要一桶水。',
        food: '暴雪里扫雪干活，多吃一份面包。',
        fuel: '寒潮过境，炉子得多烧一捆柴。',
        late: '进入深冬：每晚两类各多要 1 份，共 5 份。'
      },
      lateShort: '第 18 天起',
      bidTag: '纸条', sealVerb: '封好',
      pickVerb: '挑箱',
      discardBack: '搬回铺里',
      out: { title: '第 {n} 晚下山', line: '小火苗全灭了，你坐上最后一班雪橇下山。', verb: '下山' },
      win: { token: '开春的雪滴花', line: '{name} 熬过了整个冬天，迎来开春。', short: '迎来开春' },
      people: {
        you: { name: '你', trait: '', job: '新来的住户', desc: '一顶素色毛线帽，一条旧围巾。' },
        careful: { name: '栗伯', trait: '谨慎', job: '老农夫', desc: '戴毛线帽的老农夫，先算今晚缺什么。' },
        future: { name: '温秤', trait: '远见', job: '磨坊主', desc: '戴眼镜记账，总把明晚也算进去。' },
        bold: { name: '阿钳', trait: '争先', job: '铁匠学徒', desc: '年轻冲动，看到好货箱就想先抢。' }
      },
      nightTitle: '围炉夜结',
      homeCta: '进山谷'
    }
  };

  /* 带 {n}/{name} 的简单替换 */
  SA.fmt = function (s, o) {
    return String(s).replace(/\{(\w+)\}/g, function (_, k) { return o[k] === undefined ? '' : o[k]; });
  };
})(typeof window !== 'undefined' ? window : globalThis);
