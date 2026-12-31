// Personal boards: made for one group's party (a friend, a birthday, a farewell).
// They are never in the random rotation and /api/topics only sends one to a page that asks
// for it by id, so the details stay off the public board list. Open a board with
// /vibe?board=<id>; that device then keeps it in Vibe Guess's "Next board" list.
// Every answer is shown each time (no pool rotation), so a board can hold any number of answers.
// Never put a personal board in analytics: the games send topic "personal" instead of the id.

const t = (text, difficulty, aliases = [], gloss = '') => ({ key: text, text, difficulty, aliases, gloss });

export default [
  {
    id: 'rakesh', locale: 'en-US', style: 'contextual', kids: true, personal: true,
    prompt: '10 things about Rakesh',
    answers: [
      t('Most helpful', 'common', ['helpful', 'most helpful person', 'helps everyone', 'very helpful']),
      t('Calm, cool and patient', 'common', ['calm', 'cool', 'patient', 'never gets angry', 'chill', 'calm and cool']),
      t('Loves kids', 'common', ['loves children', 'great with kids', 'kids love him', 'good with children']),
      t('Always has a smile', 'common', ['smile', 'always smiling', 'smiley', 'smiling face', 'happy face']),
      t('Always there to help', 'common', ['always there', 'there for us', 'shows up when you need', 'never says no']),
      t('Go-to person for any advice', 'medium', ['advice', 'go to person', 'ask for advice', 'advisor', 'mentor', 'guide']),
      t('Apple veteran', 'medium', ['apple', 'works at apple', 'apple employee', 'cupertino', 'iphone']),
      t('Last name is Potthuluri', 'medium', ['potthuluri', 'pothuluri', 'pottuluri', 'pothu luri', 'surname', 'last name']),
      t('Sunnyvale Sai Baba', 'obscure', ['sai baba', 'sunnyvale baba', 'baba of sunnyvale', 'sunnyvale']),
      t('Won an unimaginable green card fight against the US government', 'obscure', ['green card', 'immigration', 'uscis', 'fought the government', 'visa fight', 'beat the government']),
    ],
  },
  {
    id: 'eashan', locale: 'en-US', style: 'contextual', kids: true, personal: true,
    prompt: '11 things about Eashan',
    answers: [
      t('6 years old', 'common', ['six years old', 'six', 'age six', '6 years', 'six year old']),
      t('In 1st grade', 'common', ['first grade', '1st grade', 'grade one', 'first standard', 'first class']),
      t('Loves Taco Bell', 'common', ['taco bell', 'tacos', 'burrito', 'loves tacos']),
      t('Plays soccer', 'common', ['soccer', 'football', 'kicks the ball', 'soccer player']),
      t('Loves playing with friends', 'common', ['plays with friends', 'friends', 'playdates', 'playing with friends']),
      t('Talks super fast', 'medium', ['talks fast', 'fast talker', 'speaks fast', 'nonstop talking', 'chatterbox']),
      t('Loves Dad', 'medium', ['dad', 'daddy', 'loves his dad', 'nanna', 'father', 'papa']),
      t('Best friend is Amarthya', 'obscure', ['amarthya', 'amartya', 'best friend', 'bff']),
      t('Goes to Millikin Elementary', 'medium', ['millikin', 'milliken', 'millikan', 'millikin elementary', 'his school']),
      t('Lives in Bonnie Terrace Apartments', 'obscure', ['bonnie terrace', 'bonnie terrace apartments', 'bonnie']),
      t('Hates Braly Elementary', 'obscure', ['braly', 'braley', 'brawley', 'braly elementary', 'braly school']),
    ],
  },
  {
    id: 'sreenivas', locale: 'en-US', style: 'contextual', kids: true, personal: true,
    prompt: '10 things about Sreenivas',
    answers: [
      t('AI champion', 'common', ['ai', 'artificial intelligence', 'ai expert', 'ai guru', 'chatgpt', 'loves ai']),
      t('Go-to person for any advice', 'common', ['advice', 'go to person', 'ask for advice', 'advisor', 'mentor', 'guide']),
      t('Always encouraging and supportive', 'common', ['encouraging', 'supportive', 'motivates everyone', 'motivator', 'cheers us on', 'always supports']),
      t('Loves movies', 'common', ['movies', 'cinema', 'films', 'movie buff', 'first day first show']),
      t('Loves exploring new restaurants and cuisines', 'common', ['foodie', 'new restaurants', 'restaurants', 'new cuisines', 'tries new food', 'food explorer']),
      t('Party organizing champion', 'medium', ['party organizer', 'organizes parties', 'party planner', 'event organizer', 'parties']),
      t('Stock market expert', 'medium', ['stocks', 'stock market', 'investing', 'trading', 'share market', 'investor']),
      t('Genentech veteran', 'medium', ['genentech', 'works at genentech', 'biotech', 'gene tech']),
      t("Active member of the boys' group", 'medium', ['boys group', 'boys gang', 'boys night', 'the guys', 'boys whatsapp group']),
      t('Role model for parenting, together with Devi garu', 'obscure', ['parenting', 'role model', 'role model parents', 'great parents', 'devi garu', 'devi']),
    ],
  },
];
