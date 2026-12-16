// The sample items on the landing page. Made-up listings that show what a finished one looks like: nobody is
// selling these, and the prices are samples, not comps. photo is null when the site has no photo of the item.
export const EXAMPLES = [
  { slug: 'headphones', chip: 'Headphones', photo: '/items/airpods.jpg', alt: 'White wireless earbuds next to their charging case', title: 'AirPods Pro with charging case', price: 95, condition: 'Used, good', category: 'Electronics',
    description: ['AirPods Pro with the charging case. Both earbuds and the case are in the photo.', 'Light marks from normal use. Wiped down and ready to go.', 'Local pickup. You can pair them with your phone before you pay.'] },
  { slug: 'game-console', chip: 'Game console', photo: null, icon: 'console', title: 'Nintendo Switch with dock and controllers', price: 150, condition: 'Used, good', category: 'Video games',
    description: ['Nintendo Switch with the dock, both Joy-Con controllers, power adapter and HDMI cable.', 'A few light scratches on the back. The screen is clean.', 'Local pickup. Happy to turn it on and show you a game running first.'] },
  { slug: 'office-chair', chip: 'Office chair', photo: '/items/chair.jpg', alt: 'Black mesh office chair with armrests on a white background', title: 'Ergonomic mesh office chair, black', price: 140, condition: 'Used, good', category: 'Furniture',
    description: ['Black ergonomic office chair with a mesh seat and back, padded armrests and five wheels.', 'The mesh has no tears. Small scuffs on the base.', 'Local pickup. It rolls, but bring a car with room for it.'] },
  { slug: 'old-iphone', chip: 'Old iPhone', photo: null, icon: 'phone', title: 'iPhone 12, 64 GB, unlocked', price: 160, condition: 'Used, fair', category: 'Cell phones',
    description: ['iPhone 12 with 64 GB of storage, unlocked for any carrier. Phone only, no charger.', 'Small scratches on the screen and one scuffed corner. Erased and signed out of iCloud.', 'Local pickup. Bring your SIM and test it before you pay.'] },
];
export const getExample = (slug) => EXAMPLES.find((e) => e.slug === slug) || null;
