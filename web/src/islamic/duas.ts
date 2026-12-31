export interface Dua {
  id: string
  title: string
  arabic: string
  /** How it sounds, for those who do not read Arabic. */
  sound: string
  meaning: string
  source: string
  /** How many times it is said. */
  times?: number
  note?: string
}

const BISMILLAH = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ'

/** The Arabic follows the named source. Verses of the Quran are the simple text of tanzil.net, unchanged. */
export const DUAS = {
  after: [
    {
      id: 'istighfar',
      title: 'Ask for forgiveness',
      arabic: 'أَسْتَغْفِرُ اللَّهَ',
      sound: 'Astaghfirullah',
      meaning: 'I ask Allah for forgiveness.',
      source: 'Sahih Muslim 591',
      times: 3,
    },
    {
      id: 'salam',
      title: 'Allahumma antas-salam',
      arabic: 'اللَّهُمَّ أَنْتَ السَّلاَمُ وَمِنْكَ السَّلاَمُ تَبَارَكْتَ ذَا الْجَلاَلِ وَالإِكْرَامِ',
      sound: 'Allahumma antas-salam, wa minkas-salam, tabarakta dhal-jalali wal-ikram',
      meaning: 'O Allah, You are Peace and peace comes from You. Blessed are You, full of majesty and honor.',
      source: 'Sahih Muslim 591, 592',
    },
    {
      id: 'tahlil',
      title: 'La ilaha illallah, and none can hold back',
      arabic:
        'لاَ إِلَهَ إِلاَّ اللَّهُ، وَحْدَهُ لاَ شَرِيكَ لَهُ، لَهُ الْمُلْكُ، وَلَهُ الْحَمْدُ، وَهْوَ عَلَى كُلِّ شَىْءٍ قَدِيرٌ، اللَّهُمَّ لاَ مَانِعَ لِمَا أَعْطَيْتَ، وَلاَ مُعْطِيَ لِمَا مَنَعْتَ، وَلاَ يَنْفَعُ ذَا الْجَدِّ مِنْكَ الْجَدُّ',
      sound: "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa huwa 'ala kulli shay'in qadir. Allahumma la mani'a lima a'tayt, wa la mu'tiya lima mana't, wa la yanfa'u dhal-jaddi minkal-jadd",
      meaning: 'There is no god but Allah alone, without partner. His is the kingdom and His is the praise, and He is able to do all things. O Allah, nobody can hold back what You give or give what You hold back, and no one’s fortune helps them against You.',
      source: 'Sahih al-Bukhari 6330, 844',
    },
    {
      id: 'help',
      title: 'Help me remember You',
      arabic: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ',
      sound: "Allahumma a'inni 'ala dhikrika wa shukrika wa husni 'ibadatik",
      meaning: 'O Allah, help me to remember You, to thank You and to worship You well.',
      source: 'Sunan Abi Dawud 1522',
    },
    {
      id: 'subhanallah',
      title: 'Tasbih after prayer',
      arabic: 'سُبْحَانَ اللَّهِ',
      sound: 'Subhanallah',
      meaning: 'Glory be to Allah.',
      source: 'Sahih Muslim 597',
      times: 33,
    },
    { id: 'alhamdulillah', title: 'Praise', arabic: 'الْحَمْدُ لِلَّهِ', sound: 'Alhamdulillah', meaning: 'Praise be to Allah.', source: 'Sahih Muslim 597', times: 33 },
    { id: 'akbar', title: 'Takbir', arabic: 'اللَّهُ أَكْبَرُ', sound: 'Allahu akbar', meaning: 'Allah is the greatest.', source: 'Sahih Muslim 597', times: 33 },
    {
      id: 'hundred',
      title: 'To complete one hundred',
      arabic: 'لاَ إِلَهَ إِلاَّ اللَّهُ وَحْدَهُ لاَ شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَىْءٍ قَدِيرٌ',
      sound: "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa huwa 'ala kulli shay'in qadir",
      meaning: 'There is no god but Allah alone, without partner. His is the kingdom and His is the praise, and He is able to do all things.',
      source: 'Sahih Muslim 597',
    },
    {
      id: 'kursi',
      title: 'Ayat al-Kursi',
      arabic:
        'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَنْ ذَا الَّذِي يَشْفَعُ عِنْدَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
      sound:
        "Allahu la ilaha illa huwal-hayyul-qayyum. La ta'khudhuhu sinatuw wa la nawm. Lahu ma fis-samawati wa ma fil-ard. Man dhal-ladhi yashfa'u 'indahu illa bi-idhnih. Ya'lamu ma bayna aydihim wa ma khalfahum. Wa la yuhituna bi-shay'im min 'ilmihi illa bima sha'. Wasi'a kursiyyuhus-samawati wal-ard. Wa la ya'uduhu hifzuhuma. Wa huwal-'aliyyul-'azim",
      meaning:
        'Allah: there is no god but Him, the Living, who sustains all. Neither drowsiness nor sleep takes Him. All in the heavens and on the earth is His. Who could intercede with Him without His leave? He knows what is before them and what is behind them, and they grasp nothing of His knowledge except what He wills. His Seat holds the heavens and the earth, and keeping them does not tire Him. He is the Most High, the Most Great.',
      source: 'Quran 2:255. After prayer: Bulugh al-Maram 326',
    },
    {
      id: 'ikhlas',
      title: 'Surah al-Ikhlas',
      arabic: `${BISMILLAH} ۝ قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ ۝ لَمْ يَلِدْ وَلَمْ يُولَدْ ۝ وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ`,
      sound: 'Qul huwallahu ahad. Allahus-samad. Lam yalid wa lam yulad. Wa lam yakul-lahu kufuwan ahad',
      meaning: 'Say: He is Allah, One. Allah, on whom all depend. He has no child and was not born. And there is none like Him.',
      source: 'Quran 112. After prayer: Sunan Abi Dawud 1523',
    },
    {
      id: 'falaq',
      title: 'Surah al-Falaq',
      arabic: `${BISMILLAH} ۝ قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ ۝ مِنْ شَرِّ مَا خَلَقَ ۝ وَمِنْ شَرِّ غَاسِقٍ إِذَا وَقَبَ ۝ وَمِنْ شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ ۝ وَمِنْ شَرِّ حَاسِدٍ إِذَا حَسَدَ`,
      sound: "Qul a'udhu bi-rabbil-falaq. Min sharri ma khalaq. Wa min sharri ghasiqin idha waqab. Wa min sharrin-naffathati fil-'uqad. Wa min sharri hasidin idha hasad",
      meaning: 'Say: I seek refuge with the Lord of the daybreak, from the harm of what He created, from the harm of the night when it grows dark, from the harm of those who blow on knots, and from the harm of an envier who envies.',
      source: 'Quran 113. After prayer: Sunan Abi Dawud 1523',
    },
    {
      id: 'nas',
      title: 'Surah an-Nas',
      arabic: `${BISMILLAH} ۝ قُلْ أَعُوذُ بِرَبِّ النَّاسِ ۝ مَلِكِ النَّاسِ ۝ إِلَٰهِ النَّاسِ ۝ مِنْ شَرِّ الْوَسْوَاسِ الْخَنَّاسِ ۝ الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ ۝ مِنَ الْجِنَّةِ وَالنَّاسِ`,
      sound: "Qul a'udhu bi-rabbin-nas. Malikin-nas. Ilahin-nas. Min sharril-waswasil-khannas. Alladhi yuwaswisu fi sudurin-nas. Minal-jinnati wan-nas",
      meaning: 'Say: I seek refuge with the Lord of mankind, the King of mankind, the God of mankind, from the harm of the whisperer who withdraws, who whispers into the hearts of mankind, from among jinn and mankind.',
      source: 'Quran 114. After prayer: Sunan Abi Dawud 1523',
    },
    {
      id: 'knowledge',
      title: 'After Fajr',
      arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلاً مُتَقَبَّلاً',
      sound: "Allahumma inni as'aluka 'ilman nafi'an, wa rizqan tayyiban, wa 'amalan mutaqabbalan",
      meaning: 'O Allah, I ask You for knowledge that benefits, provision that is good, and deeds that are accepted.',
      source: 'Sunan Ibn Majah 925',
    },
    {
      id: 'witr',
      title: 'After Witr',
      arabic: 'سُبْحَانَ الْمَلِكِ الْقُدُّوسِ',
      sound: 'Subhanal-malikil-quddus',
      meaning: 'Glory be to the King, the Holy.',
      source: 'Sunan an-Nasa’i 1736',
      times: 3,
    },
  ],
  day: [
    {
      id: 'sayyid',
      title: 'Sayyidul istighfar',
      arabic:
        'اللَّهُمَّ أَنْتَ رَبِّي لاَ إِلَهَ إِلاَّ أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ، وَأَبُوءُ لَكَ بِذَنْبِي، فَاغْفِرْ لِي، فَإِنَّهُ لاَ يَغْفِرُ الذُّنُوبَ إِلاَّ أَنْتَ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ',
      sound:
        "Allahumma anta rabbi la ilaha illa ant, khalaqtani wa ana 'abduk, wa ana 'ala 'ahdika wa wa'dika mastata't, abu'u laka bi-ni'matik, wa abu'u laka bi-dhanbi, faghfir li, fa-innahu la yaghfirudh-dhunuba illa ant, a'udhu bika min sharri ma sana't",
      meaning:
        'O Allah, You are my Lord, there is no god but You. You created me and I am Your servant, and I keep my promise to You as well as I can. I acknowledge Your favor and I acknowledge my sin, so forgive me, for none forgives sins but You. I seek refuge with You from the harm of what I have done.',
      source: 'Sahih al-Bukhari 6323, 6306',
      note: 'Morning and evening',
    },
    {
      id: 'morning',
      title: 'In the morning',
      arabic: 'اللَّهُمَّ بِكَ أَصْبَحْنَا وَبِكَ أَمْسَيْنَا وَبِكَ نَحْيَا وَبِكَ نَمُوتُ وَإِلَيْكَ النُّشُورُ',
      sound: 'Allahumma bika asbahna, wa bika amsayna, wa bika nahya, wa bika namutu, wa ilaykan-nushur',
      meaning: 'O Allah, by You we reach the morning and by You the evening, by You we live and by You we die, and to You is the rising.',
      source: 'Sunan Abi Dawud 5068',
    },
    {
      id: 'evening',
      title: 'In the evening',
      arabic: 'اللَّهُمَّ بِكَ أَمْسَيْنَا وَبِكَ نَحْيَا وَبِكَ نَمُوتُ وَإِلَيْكَ النُّشُورُ',
      sound: 'Allahumma bika amsayna, wa bika nahya, wa bika namutu, wa ilaykan-nushur',
      meaning: 'O Allah, by You we reach the evening, by You we live and by You we die, and to You is the rising.',
      source: 'Sunan Abi Dawud 5068',
    },
    {
      id: 'protect',
      title: 'For protection',
      arabic: 'بِسْمِ اللَّهِ الَّذِي لاَ يَضُرُّ مَعَ اسْمِهِ شَىْءٌ فِي الأَرْضِ وَلاَ فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
      sound: "Bismillahil-ladhi la yadurru ma'asmihi shay'un fil-ardi wa la fis-sama', wa huwas-sami'ul-'alim",
      meaning: 'In the name of Allah, with whose name nothing on earth or in heaven can harm. He is the All-Hearing, the All-Knowing.',
      source: 'Sunan Abi Dawud 5088',
      times: 3,
      note: 'Morning and evening',
    },
    {
      id: 'bihamdihi',
      title: 'Glory and praise',
      arabic: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
      sound: 'Subhanallahi wa bihamdihi',
      meaning: 'Glory be to Allah, and praise be to Him.',
      source: 'Sahih Muslim 2692',
      times: 100,
      note: 'Morning and evening',
    },
  ],
  life: [
    { id: 'sleep', title: 'Going to sleep', arabic: 'بِاسْمِكَ أَمُوتُ وَأَحْيَا', sound: 'Bismika amutu wa ahya', meaning: 'In Your name I die and I live.', source: 'Sahih al-Bukhari 6312' },
    {
      id: 'wake',
      title: 'Waking up',
      arabic: 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ',
      sound: "Alhamdu lillahil-ladhi ahyana ba'da ma amatana wa ilayhin-nushur",
      meaning: 'Praise be to Allah, who gave us life after He had made us die, and to Him is the rising.',
      source: 'Sahih al-Bukhari 6312',
    },
    {
      id: 'forgot',
      title: 'Forgot Bismillah before eating',
      arabic: 'بِسْمِ اللَّهِ أَوَّلَهُ وَآخِرَهُ',
      sound: 'Bismillahi awwalahu wa akhirahu',
      meaning: 'In the name of Allah, at its beginning and at its end.',
      source: 'Sunan Abi Dawud 3767',
    },
    {
      id: 'eaten',
      title: 'After eating',
      arabic: 'الْحَمْدُ لِلَّهِ الَّذِي أَطْعَمَنِي هَذَا وَرَزَقَنِيهِ مِنْ غَيْرِ حَوْلٍ مِنِّي وَلاَ قُوَّةٍ',
      sound: "Alhamdu lillahil-ladhi at'amani hadha wa razaqanihi min ghayri hawlin minni wa la quwwah",
      meaning: 'Praise be to Allah, who fed me this and provided it for me without any strength or power of my own.',
      source: 'Jami at-Tirmidhi 3458',
    },
    {
      id: 'leave',
      title: 'Leaving home',
      arabic: 'بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ لاَ حَوْلَ وَلاَ قُوَّةَ إِلاَّ بِاللَّهِ',
      sound: "Bismillah, tawakkaltu 'alallah, la hawla wa la quwwata illa billah",
      meaning: 'In the name of Allah. I put my trust in Allah. There is no strength and no power except with Allah.',
      source: 'Sunan Abi Dawud 5095',
    },
    { id: 'enter', title: 'Entering the mosque', arabic: 'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ', sound: 'Allahummaf-tah li abwaba rahmatik', meaning: 'O Allah, open the doors of Your mercy for me.', source: 'Sahih Muslim 713' },
    { id: 'exit', title: 'Leaving the mosque', arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ', sound: "Allahumma inni as'aluka min fadlik", meaning: 'O Allah, I ask You of Your bounty.', source: 'Sahih Muslim 713' },
    {
      id: 'toilet',
      title: 'Entering the toilet',
      arabic: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْخُبُثِ وَالْخَبَائِثِ',
      sound: "Allahumma inni a'udhu bika minal-khubuthi wal-khaba'ith",
      meaning: 'O Allah, I seek refuge with You from evil beings, male and female.',
      source: 'Sahih al-Bukhari 6322',
    },
    {
      id: 'iftar',
      title: 'Breaking the fast',
      arabic: 'ذَهَبَ الظَّمَأُ وَابْتَلَّتِ الْعُرُوقُ وَثَبَتَ الأَجْرُ إِنْ شَاءَ اللَّهُ',
      sound: "Dhahabaz-zama'u wabtallatil-'uruqu wa thabatal-ajru in sha' Allah",
      meaning: 'The thirst is gone, the veins are moist, and the reward is certain, if Allah wills.',
      source: 'Sunan Abi Dawud 2357',
    },
    {
      id: 'qunut',
      title: 'Qunut in Witr',
      arabic:
        'اللَّهُمَّ اهْدِنِي فِيمَنْ هَدَيْتَ وَعَافِنِي فِيمَنْ عَافَيْتَ وَتَوَلَّنِي فِيمَنْ تَوَلَّيْتَ وَبَارِكْ لِي فِيمَا أَعْطَيْتَ وَقِنِي شَرَّ مَا قَضَيْتَ إِنَّكَ تَقْضِي وَلاَ يُقْضَى عَلَيْكَ وَإِنَّهُ لاَ يَذِلُّ مَنْ وَالَيْتَ وَلاَ يَعِزُّ مَنْ عَادَيْتَ تَبَارَكْتَ رَبَّنَا وَتَعَالَيْتَ',
      sound:
        "Allahummah-dini fiman hadayt, wa 'afini fiman 'afayt, wa tawallani fiman tawallayt, wa barik li fima a'tayt, wa qini sharra ma qadayt, innaka taqdi wa la yuqda 'alayk, wa innahu la yadhillu man walayt, wa la ya'izzu man 'adayt, tabarakta rabbana wa ta'alayt",
      meaning:
        'O Allah, guide me among those You guided, keep me well among those You kept well, befriend me among those You befriended, bless me in what You gave, and protect me from the harm of what You decreed. You decree and none decrees against You. Nobody whom You befriend is brought low, and nobody whom You oppose is honored. Blessed are You, our Lord, and exalted.',
      source: 'Sunan Abi Dawud 1425',
      note: 'Many people in Bangladesh say another qunut in Witr. Both are known.',
    },
  ],
} satisfies Record<string, Dua[]>

export type DuaGroup = keyof typeof DUAS
export const GROUPS: Record<DuaGroup, string> = { after: 'After prayer', day: 'Morning and evening', life: 'Every day' }

export interface Dhikr {
  name: string
  arabic: string
  target: number
}
/** What can be counted from the start. The name is also what is saved. */
export const DHIKR: Dhikr[] = [
  { name: 'Subhanallah', arabic: 'سُبْحَانَ اللَّهِ', target: 33 },
  { name: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ', target: 33 },
  { name: 'Allahu akbar', arabic: 'اللَّهُ أَكْبَرُ', target: 33 },
  { name: 'Astaghfirullah', arabic: 'أَسْتَغْفِرُ اللَّهَ', target: 100 },
  { name: 'La ilaha illallah', arabic: 'لاَ إِلَهَ إِلاَّ اللَّهُ', target: 100 },
  { name: 'Subhanallahi wa bihamdihi', arabic: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', target: 100 },
  { name: 'La hawla wa la quwwata illa billah', arabic: 'لاَ حَوْلَ وَلاَ قُوَّةَ إِلاَّ بِاللَّهِ', target: 100 },
  { name: 'Durood', arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ', target: 100 },
]

/** Offered for the daily list. Everything on it can be changed. */
export const SUGGESTED_AMAL = ['Morning duas', 'Evening duas', 'Read Quran', 'Istighfar 100 times', 'Durood', 'Surah al-Mulk before sleep', 'Give sadaqah', "Surah al-Kahf on Jumu'ah"]
