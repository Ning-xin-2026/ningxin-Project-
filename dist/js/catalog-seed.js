// 初始目录只定义一次；线上变更由共享存储持久化。
const seedItems = [
  {
    "id": 1,
    "name": "负极焊接区划痕/非脏污类暗痕",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 2,
    "name": "负极焊接区脏污",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 3,
    "name": "极柱划痕",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 4,
    "name": "极柱凹坑",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 5,
    "name": "铝钉焊接",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 6,
    "name": "极柱残缺",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 7,
    "name": "绝缘片破损",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 8,
    "name": "R角残缺",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 9,
    "name": "R角划伤",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 10,
    "name": "绝缘膜划伤",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 11,
    "name": "绝缘膜脏污",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 12,
    "name": "绝缘膜气泡",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 13,
    "name": "绝缘膜压痕",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 14,
    "name": "绝缘膜破损",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 15,
    "name": "绝缘膜重叠区起翘褶皱",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 16,
    "name": "绝缘膜超出",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 17,
    "name": "绝缘膜重叠区翘边",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 18,
    "name": "绝缘膜底部褶皱",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 19,
    "name": "二维码模糊",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 20,
    "name": "绝缘膜异物",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 21,
    "name": "二维码偏移",
    "group": "蓝膜类",
    "enabled": true
  },
  {
    "id": 22,
    "name": "盖板脏污",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 23,
    "name": "盖板/扣边生锈",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 24,
    "name": "绝缘圈泛黄变色",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 25,
    "name": "绝缘圈封口歪斜",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 26,
    "name": "盖板划伤",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 27,
    "name": "封口毛刺",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 28,
    "name": "扣边变形",
    "group": "壳体类",
    "enabled": true
  },
  {
    "id": 29,
    "name": "柱面凹坑",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 30,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 31,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 32,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 33,
    "name": "未知",
    "group": "其他类",
    "enabled": true
  },
  {
    "id": 34,
    "name": "HV不良",
    "group": "其他类",
    "enabled": true
  }
];

// 细类编号只在所属父项内有效。前端和服务端读取同一张表。
const subtypeNames={14:["点状","线状","顶部","普通"],28:["普通","点","太阳纹"]};

// 条码用于去重，分类和位置只在展示条码时拼接。
const filmPositions=["上","中","下"];
function filmCodeText(round,code){
  const key="code:"+code;
  const parts=[subtypeNames[14][(round.damageTypes?.[key]||0)-1],round.positions?.[key]].filter(Boolean);
  return parts.length?code+"（"+parts.join(" ")+"）":code;
}
