// The classes on the site and the simulations in each.
//
// To add a class: add an entry here and create classes/<id>/index.html
// (copy an existing class page and change data-class and <title>).
//
// To add a simulation to a class: build it in classes/<id>/<sim-folder>/index.html
// and add it to that class's `simulations` list:
//   { title: '…', href: '<sim-folder>/index.html', topic: '…', description: '…', tags: ['…'] }
window.CATALOG = [
  {
    id: 'physics-1',
    title: 'Physics 1',
    subject: 'Physics',
    color: '#e0b04f',
    description: 'Motion, forces, energy and momentum: the core of introductory mechanics.',
    topics: [
      'Kinematics',
      'Forces and Newton’s laws',
      'Circular motion and gravitation',
      'Work and energy',
      'Momentum and collisions',
      'Rotation and torque',
      'Oscillations',
      'Waves and sound',
    ],
    simulations: [
      {
        title: 'Constant Velocity Carts',
        href: 'constant-velocity/index.html',
        topic: 'Kinematics',
        description: 'Build a lab bench of tracks and carts, time them with a stopwatch and photogates, and predict when and where they will crash: head-on, catching up, or where two tracks cross.',
        tags: ['Constant velocity', 'Distance = speed × time', 'Predicting collisions', 'Photogates & motion maps'],
      },
    ],
  },
  {
    id: 'chemistry',
    title: 'Chemistry',
    subject: 'Chemistry',
    color: '#5ec8b8',
    description: 'Atoms, bonds and reactions: how matter is built and how it changes.',
    topics: [
      'Atomic structure',
      'Periodic trends',
      'Chemical bonding',
      'Gas laws',
      'Stoichiometry',
      'Reaction rates',
      'Equilibrium',
      'Acids and bases',
    ],
    simulations: [],
  },
];
