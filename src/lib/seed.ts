import { db } from './db';
import { importHymns, loadHymnLibrary, type LibraryHymn } from './hymns';
import { saveTheme } from './settings';
import { newKey } from './slides';
import { toDateInput } from './dates';

// Public-domain hymns to get a new installation started.
const HYMNS: LibraryHymn[] = [
  {
    title: 'Amazing Grace',
    author: 'John Newton (1779)',
    number: '1',
    lyrics: `Verse 1
Amazing grace! How sweet the sound
That saved a wretch like me!
I once was lost, but now am found;
Was blind, but now I see.

Verse 2
'Twas grace that taught my heart to fear,
And grace my fears relieved;
How precious did that grace appear
The hour I first believed.

Verse 3
Through many dangers, toils and snares,
I have already come;
'Tis grace hath brought me safe thus far,
And grace will lead me home.

Verse 4
When we've been there ten thousand years,
Bright shining as the sun,
We've no less days to sing God's praise
Than when we'd first begun.`,
  },
  {
    title: 'Blessed Assurance',
    author: 'Fanny J. Crosby (1873)',
    number: '2',
    lyrics: `Verse 1
Blessed assurance, Jesus is mine!
O what a foretaste of glory divine!
Heir of salvation, purchase of God,
Born of His Spirit, washed in His blood.

Chorus
This is my story, this is my song,
Praising my Saviour all the day long;
This is my story, this is my song,
Praising my Saviour all the day long.

Verse 2
Perfect submission, perfect delight,
Visions of rapture now burst on my sight;
Angels descending bring from above
Echoes of mercy, whispers of love.

Verse 3
Perfect submission, all is at rest,
I in my Saviour am happy and blest,
Watching and waiting, looking above,
Filled with His goodness, lost in His love.`,
  },
  {
    title: 'Holy, Holy, Holy',
    author: 'Reginald Heber (1826)',
    number: '3',
    lyrics: `Verse 1
Holy, holy, holy! Lord God Almighty!
Early in the morning our song shall rise to Thee;
Holy, holy, holy, merciful and mighty!
God in three Persons, blessed Trinity!

Verse 2
Holy, holy, holy! All the saints adore Thee,
Casting down their golden crowns around the glassy sea;
Cherubim and seraphim falling down before Thee,
Which wert, and art, and evermore shalt be.

Verse 3
Holy, holy, holy! Though the darkness hide Thee,
Though the eye of sinful man Thy glory may not see;
Only Thou art holy; there is none beside Thee,
Perfect in power, in love, and purity.

Verse 4
Holy, holy, holy! Lord God Almighty!
All Thy works shall praise Thy name, in earth, and sky, and sea;
Holy, holy, holy; merciful and mighty!
God in three Persons, blessed Trinity!`,
  },
  {
    title: 'What a Friend We Have in Jesus',
    author: 'Joseph M. Scriven (1855)',
    number: '4',
    lyrics: `Verse 1
What a friend we have in Jesus,
All our sins and griefs to bear!
What a privilege to carry
Everything to God in prayer!
O what peace we often forfeit,
O what needless pain we bear,
All because we do not carry
Everything to God in prayer!

Verse 2
Have we trials and temptations?
Is there trouble anywhere?
We should never be discouraged;
Take it to the Lord in prayer.
Can we find a friend so faithful
Who will all our sorrows share?
Jesus knows our every weakness;
Take it to the Lord in prayer.`,
  },
  {
    title: 'It Is Well with My Soul',
    author: 'Horatio G. Spafford (1873)',
    number: '5',
    lyrics: `Verse 1
When peace like a river attendeth my way,
When sorrows like sea billows roll;
Whatever my lot, Thou hast taught me to say,
It is well, it is well with my soul.

Chorus
It is well with my soul,
It is well, it is well with my soul.

Verse 2
Though Satan should buffet, though trials should come,
Let this blest assurance control,
That Christ has regarded my helpless estate,
And hath shed His own blood for my soul.

Verse 3
My sin, oh, the bliss of this glorious thought!
My sin, not in part but the whole,
Is nailed to the cross, and I bear it no more,
Praise the Lord, praise the Lord, O my soul!`,
  },
  {
    title: 'Rock of Ages',
    author: 'Augustus M. Toplady (1763)',
    number: '6',
    lyrics: `Verse 1
Rock of Ages, cleft for me,
Let me hide myself in Thee;
Let the water and the blood,
From Thy wounded side which flowed,
Be of sin the double cure;
Save from wrath and make me pure.

Verse 2
Not the labours of my hands
Can fulfil Thy law's demands;
Could my zeal no respite know,
Could my tears forever flow,
All for sin could not atone;
Thou must save, and Thou alone.

Verse 3
While I draw this fleeting breath,
When mine eyes shall close in death,
When I soar to worlds unknown,
See Thee on Thy judgment throne,
Rock of Ages, cleft for me,
Let me hide myself in Thee.`,
  },
];

export async function seedStarterContent(churchName: string) {
  await saveTheme({ churchName });
  await db.categories.bulkAdd([{ name: 'Hymns' }, { name: 'Praise' }, { name: 'Worship' }, { name: 'Choruses' }]);
  const now = Date.now();
  // Prefer the full bundled hymn library; fall back to the built-in starter hymns.
  let hymns: LibraryHymn[] = HYMNS;
  try {
    hymns = await loadHymnLibrary();
  } catch {
    /* offline before first cache — use the built-in six */
  }
  const { ids: songIds } = await importHymns(hymns);
  const annId = await db.announcements.add({
    title: 'Welcome!',
    description: `Welcome to ${churchName}. We are glad you are worshipping with us today.\nPlease join us after the service for fellowship.`,
    favorite: true,
    updatedAt: now,
  });
  const today = toDateInput(new Date());
  await db.programmes.add({
    name: 'Sample Sunday Service',
    date: today,
    updatedAt: now,
    items: [
      { key: newKey(), type: 'announcement', announcementId: annId as number },
      { key: newKey(), type: 'song', songId: songIds[0] },
      { key: newKey(), type: 'scripture', ref: { book: 18, chapter: 23, verses: [1, 2, 3, 4, 5, 6] } },
      { key: newKey(), type: 'song', songId: songIds[1] },
      { key: newKey(), type: 'scripture', ref: { book: 42, chapter: 3, verses: [16, 17] } },
    ],
  });
}
