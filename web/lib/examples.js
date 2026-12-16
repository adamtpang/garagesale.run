// The sample items on the landing page. Made-up listings that show what a finished one looks like: nobody is
// selling these, and the prices are samples, not comps. credit is the photographer, as each photo's license asks.
export const EXAMPLES = [
  { slug: 'headphones', chip: 'Headphones', photo: '/items/airpods.jpg', alt: 'White wireless earbuds next to their charging case', title: 'AirPods Pro with charging case', price: 95, condition: 'Used, good', category: 'Electronics',
    credit: { name: 'Hajoon0102', license: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/wiki/File:AirPods_Pro_(2nd_generation).jpg' },
    description: ['AirPods Pro with the charging case. Both earbuds and the case are in the photo.', 'Light marks from normal use. Wiped down and ready to go.', 'Local pickup. You can pair them with your phone before you pay.'] },
  { slug: 'guitar', chip: 'Guitar', photo: '/items/guitar-one.jpg', alt: 'Acoustic guitar with a natural wood top hanging on a wall', title: 'Acoustic guitar, natural finish', price: 120, condition: 'Used, good', category: 'Musical instruments',
    credit: { name: 'Joseph Brent', license: 'CC BY-SA 2.0', cropped: true, page: 'https://commons.wikimedia.org/wiki/File:C.F._Martin_Guitar_Factory_2012-08-06_-_042.jpg' },
    description: ['Acoustic guitar with a natural wood top, cutaway body and dark pickguard.', 'Plays well. A few light marks on the body, no cracks.', 'Local pickup. Come and play it before you decide.'] },
  { slug: 'office-chair', chip: 'Office chair', photo: '/items/chair.jpg', alt: 'Black mesh office chair with armrests on a white background', title: 'Ergonomic mesh office chair, black', price: 140, condition: 'Used, good', category: 'Furniture',
    credit: { name: 'Brooklyn Museum', license: 'CC BY 3.0', page: 'https://commons.wikimedia.org/wiki/File:Aeron_chair_Brooklyn_Museum.jpg' },
    description: ['Black ergonomic office chair with a mesh seat and back, padded armrests and five wheels.', 'The mesh has no tears. Small scuffs on the base.', 'Local pickup. It rolls, but bring a car with room for it.'] },
  { slug: 'camera', chip: 'Camera', photo: '/items/camera.jpg', alt: 'Black Sony a7R IV camera body with no lens attached', title: 'Sony a7R IV mirrorless camera, body only', price: 900, condition: 'Used, good', category: 'Cameras',
    credit: { name: 'Franz van Duns', license: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/wiki/File:Sony_Alpha_7R_IV_elevated_front_view_of_camera_body_with_exposed_sensor.jpg' },
    description: ['Sony a7R IV full-frame mirrorless camera. Body only, no lens.', 'Light wear on the grip. Buttons and dials all work.', 'Local pickup. Bring an E-mount lens and take some test shots first.'] },
];
export const getExample = (slug) => EXAMPLES.find((e) => e.slug === slug) || null;
