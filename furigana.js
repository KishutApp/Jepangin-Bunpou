const FURIGANA_DICT = {
  "日本語": "にほんご",
  "新聞": "しんぶん",
  "荷物": "にもつ",
  "運ぶ": "はこぶ",
  "雨": "あめ",
  "降り出した": "ふりだした",
  "眠る": "ねむる",
  "通知": "つうち",
  "鳴った": "なった",
  "毎朝": "まいあさ",
  "夜遅く": "よるおそく",
  "来月": "らいげつ",
  "大阪支店": "おおさかしてん",
  "異動": "いどう",
  "夏祭り": "なつまつり",
  "中止": "ちゅうし",
  "分からない": "わからない",
  "言葉": "ことば",
  "調べる": "しらべる",
  "寝坊": "ねぼう",
  "少しずつ": "すこしずつ",
  "長文": "ちょうぶん",
  "読める": "よめる",
  "辛い": "からい",
  "食べ物": "たべもの",
  "食べられる": "たべられる",
  "留学": "りゅうがく",
  "お金": "おかね",
  "貯めている": "ためている",
  "聞こえる": "きこえる",
  "風邪": "かぜ",
  "暖かく": "あたたかく",
  "開ける": "あける",
  "猫": "ねこ",
  "飛び出してきた": "とびだしてきた",
  "会議": "かいぎ",
  "最中": "さいちゅう",
  "電話": "でんわ",
  "鳴ってしまった": "なってしまった",
  "食事": "しょくじ",
  "暗記力": "あんきりょく",
  "手先": "てさき",
  "器用さ": "きようさ",
  "一番": "いちばん",
  "祭り": "まつり",
  "三日間": "みっかかん",
  "開催された": "かいさいされた",
  "広範囲": "こうはんい",
  "停電": "ていでん",
  "発生した": "はっせいした",
  "両親": "りょうしん",
  "期待": "きたい",
  "音楽": "おんがく",
  "道": "みち",
  "選んだ": "えらんだ",
  "事前": "じぜん",
  "予想": "よそう",
  "参加者": "さんかしゃ",
  "多かった": "おおかった",
  "実話": "じつわ",
  "作られた": "つくられた",
  "最新": "さいしん",
  "調査データ": "ちょうさデータ",
  "報告書": "ほうこくしょ",
  "計画": "けいかく",
  "作業": "さぎょう",
  "進めている": "すすめている",
  "海岸線": "かいがんせん",
  "新しい": "あたらしい",
  "導入": "どうにゅう",
  "意見": "いけん",
  "交わされた": "かわされた",
  "開発計画": "かいはつけいかく",
  "住民": "じゅうみん",
  "話し合い": "はなしあい",
  "行われた": "おこなわれた",
  "写真": "しゃしん",
  "撮って": "とって",
  "教室": "きょうしつ",
  "水": "みず",
  "飲んで": "のんで",
  "辞書": "じしょ",
  "借りて": "かりて",
  "明日": "あした",
  "休んで": "やすんで",
  "部屋": "へや",
  "入って": "はいって",
  "図書館": "としょかん",
  "大きな": "おおきな",
  "声": "こえ",
  "話して": "はなして",
  "吸って": "すって",
  "夜": "よる",
  "遅く": "おそく",
  "かけて": "かけて",
  "お菓子": "おかし",
  "食べて": "たべて",
  "押して": "おして"
};

function hasKanji(str) {
  return /[\u4E00-\u9FFF\u3400-\u4DBF]/.test(String(str || ""));
}

function escapeFuriganaHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildFuriganaMapFromQuestion(questionObj) {
  const map = { ...FURIGANA_DICT };
  const qRaw = String(questionObj?.question || "");
  const kRaw = String(questionObj?.kana || "");

  if (qRaw && kRaw) {
    const qTokens = qRaw
      .replace(/[、。！？「」『』（）]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const kTokens = kRaw
      .replace(/[、。！？「」『』（）]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (qTokens.length === kTokens.length) {
      for (let i = 0; i < qTokens.length; i += 1) {
        if (hasKanji(qTokens[i]) && qTokens[i] !== kTokens[i] && !map[qTokens[i]]) {
          map[qTokens[i]] = kTokens[i];
        }
      }
    }
  }
  return map;
}

function renderRubyToken(token, dict) {
  if (!hasKanji(token)) {
    return escapeFuriganaHtml(token);
  }

  let reading = dict[token];
  if (!reading) {
    const sortedKeys = Object.keys(dict).sort((a, b) => b.length - a.length);
    for (const key of sortedKeys) {
      if (hasKanji(key) && token.includes(key)) {
        const idx = token.indexOf(key);
        const before = token.slice(0, idx);
        const after = token.slice(idx + key.length);
        return (
          renderRubyToken(before, dict) +
          `<ruby>${escapeFuriganaHtml(key)}<rt>${escapeFuriganaHtml(dict[key])}</rt></ruby>` +
          renderRubyToken(after, dict)
        );
      }
    }
    return escapeFuriganaHtml(token);
  }

  let kanjiPart = token;
  let kanaPart = reading;
  let suffixKana = "";

  let i = token.length - 1;
  let j = reading.length - 1;
  while (
    i >= 0 &&
    j >= 0 &&
    !hasKanji(token[i]) &&
    token[i] === reading[j]
  ) {
    suffixKana = token[i] + suffixKana;
    i -= 1;
    j -= 1;
  }

  if (suffixKana) {
    kanjiPart = token.slice(0, i + 1);
    kanaPart = reading.slice(0, j + 1);
  }

  if (!kanjiPart || !hasKanji(kanjiPart) || !kanaPart) {
    return `<ruby>${escapeFuriganaHtml(token)}<rt>${escapeFuriganaHtml(reading)}</rt></ruby>`;
  }

  return `<ruby>${escapeFuriganaHtml(kanjiPart)}<rt>${escapeFuriganaHtml(kanaPart)}</rt></ruby>${escapeFuriganaHtml(suffixKana)}`;
}

function renderFuriganaText(text, questionObj = null) {
  const raw = String(text || "");
  if (!raw || !hasKanji(raw)) {
    return escapeFuriganaHtml(raw);
  }

  const dict = buildFuriganaMapFromQuestion(questionObj);
  const sortedTerms = Object.keys(dict)
    .filter((k) => hasKanji(k))
    .sort((a, b) => b.length - a.length);

  if (!sortedTerms.length) {
    return escapeFuriganaHtml(raw);
  }

  const escapedTerms = sortedTerms.map((term) =>
    term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  );
  const pattern = new RegExp(`(${escapedTerms.join("|")})`, "g");

  return raw
    .split(pattern)
    .map((part) => {
      if (!part) return "";
      if (dict[part] && hasKanji(part)) {
        return renderRubyToken(part, dict);
      }
      return escapeFuriganaHtml(part);
    })
    .join("");
}

window.FuriganaHelper = {
  dict: FURIGANA_DICT,
  hasKanji,
  renderText: renderFuriganaText
};