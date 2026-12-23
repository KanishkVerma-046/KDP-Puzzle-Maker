// Runs right after the builder's server HTML: nothing in it can be changed until the island
// has started and shows this visitor's book (BookBuilder.tsx lifts it). Without JS it never runs.
document.querySelector('[data-builder]').inert = true;
