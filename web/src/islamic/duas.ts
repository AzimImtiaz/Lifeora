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

/** The Arabic follows the named source. Verses of the Quran are the simple text of tanzil.net, unchanged. */
export const DUAS = {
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
      id: 'witr',
      title: 'After Witr',
      arabic: 'سُبْحَانَ الْمَلِكِ الْقُدُّوسِ',
      sound: 'Subhanal-malikil-quddus',
      meaning: 'Glory be to the King, the Holy.',
      source: 'Sunan an-Nasa’i 1736',
      times: 3,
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
export const GROUPS: Record<DuaGroup, string> = { day: 'Morning and evening', life: 'Through the day' }

/** Offered for the daily list. Everything on it can be changed. */
export const SUGGESTED_AMAL = ['Morning duas', 'Evening duas', 'Read Quran', 'Istighfar 100 times', 'Durood', 'Subhanallahi wa bihamdihi 100 times', 'La ilaha illallah 100 times', 'La hawla wa la quwwata illa billah', 'Surah al-Mulk before sleep', 'Give sadaqah', "Surah al-Kahf on Jumu'ah"]
