const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const serviceAccount = require('./serviceAccountKey.json');

initializeApp({
  credential: cert(serviceAccount)
});

const db = getFirestore();

async function buildIndex() {
  console.log('Fetching directories...');
  const dirsSnapshot = await db.collection('directories').get();
  const index = [];

  dirsSnapshot.forEach(doc => {
    const d = doc.data();
    if (d.status === 'published' && d.listings && d.listings.length > 0) {
      const amenities = new Set();
      let minPrice = Infinity;
      let firstListingPhone = '';
      let firstListingPhoneDisplay = '';
      let firstListingName = d.listings[0].name;
      
      d.listings.forEach((l, i) => {
        if (i === 0) {
          firstListingPhone = l.phone || '';
          firstListingPhoneDisplay = l.phoneDisplay || '';
        }
        if (l.priceNumeric > 0 && l.priceNumeric < minPrice) minPrice = l.priceNumeric;
        if (l.nicheSpecific) {
          Object.values(l.nicheSpecific).forEach(val => {
            if (Array.isArray(val)) val.forEach(v => amenities.add(v));
            else if (typeof val === 'string' && val.length < 30) amenities.add(val);
          });
        }
      });

      index.push({
        slug: d.directory || doc.id,
        niche: d.nicheDisplay,
        location: d.locationDisplay,
        count: d.listings.length,
        minPrice: minPrice === Infinity ? 0 : minPrice,
        amenities: Array.from(amenities).slice(0, 15),
        url: `/${d.directory || doc.id}/`,
        // Added Phone Data
        sampleBusiness: firstListingName,
        samplePhone: firstListingPhone,
        samplePhoneDisplay: firstListingPhoneDisplay
      });
    }
  });

  console.log(`Found ${index.length} valid directories. Saving to Firestore...`);

  await db.collection('system').doc('semantic_index').set({
    data: JSON.stringify(index),
    lastUpdated: new Date().toISOString(),
    totalDirectories: index.length
  });

  console.log('✅ Successfully built semantic index with phone numbers!');
  process.exit(0);
}

buildIndex().catch(err => {
  console.error('❌ Error building index:', err);
  process.exit(1);
});