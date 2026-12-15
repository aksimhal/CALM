/**
 * The preprint's title and author list, in author order, as on the
 * manuscript's title page. `equal` marks equal contributions.
 */
export const PREPRINT_TITLE = 'Predicting progression in smoldering multiple ' +
  'myeloma: a dynamic AI model that updates risk at every clinical visit';

/** medRxiv, posted December 15, 2026. The URL has no version suffix, so it
 *  always opens the newest version. The DOI was not resolving yet on the day
 *  of posting, so links go to medRxiv and the DOI is shown as text. */
export const PREPRINT_URL = 'https://www.medrxiv.org/content/10.64898/2026.12.13.26370313';
export const PREPRINT_DOI = '10.64898/2026.12.13.26370313';
export const PREPRINT_CITATION = 'Simhal AK, Firestone RS, et al. ' + PREPRINT_TITLE +
  '. medRxiv 2026. doi:' + PREPRINT_DOI;

/** BibTeX from medRxiv, trimmed to the citation fields. */
export const PREPRINT_BIBTEX = `@article{Simhal2026.12.13.26370313,
  author  = {Simhal, Anish Kumar and Firestone, Ross S. and Maeng, Cecilie Velsoe and Werling, Mikkel and Akhlaghi, Theresia and Miller, Kevin and Garces, Juan-Jose and Maclachlan, Kylee H. and Mailankody, Sham and Hassoun, Hani and Shah, Urvi A. and Korde, Neha and Tan, Carlyn R. and Rajeeve, Sridevi and Hashmi, Hamza and Lesokhin, Alexander M. and Niemann, Carsten Utoft and Maura, Francesco and Usmani, Saad Z. and Thorsteinsdottir, Sigrun and Deasy, Joseph O. and Hultcrantz, Malin},
  title   = {Predicting progression in smoldering multiple myeloma: a dynamic AI model that updates risk at every clinical visit},
  journal = {medRxiv},
  year    = {2026},
  doi     = {10.64898/2026.12.13.26370313},
  url     = {https://www.medrxiv.org/content/10.64898/2026.12.13.26370313}
}`;

export const AUTHORS: { name: string; equal?: boolean }[] = [
  { name: 'Anish K. Simhal', equal: true },
  { name: 'Ross S. Firestone', equal: true },
  { name: 'Cecilie Velsoe Maeng' },
  { name: 'Mikkel Werling' },
  { name: 'Theresia Akhlaghi' },
  { name: 'Kevin Miller' },
  { name: 'Juan-Jose Garces' },
  { name: 'Kylee H. Maclachlan' },
  { name: 'Sham Mailankody' },
  { name: 'Hani Hassoun' },
  { name: 'Urvi A. Shah' },
  { name: 'Neha Korde' },
  { name: 'Carlyn R. Tan' },
  { name: 'Sridevi Rajeeve' },
  { name: 'Hamza Hashmi' },
  { name: 'Alexander M. Lesokhin' },
  { name: 'Carsten Utoft Niemann' },
  { name: 'Francesco Maura' },
  { name: 'Saad Z. Usmani' },
  { name: 'Sigrún Thorsteinsdóttir' },
  { name: 'Joseph O. Deasy', equal: true },
  { name: 'Malin Hultcrantz', equal: true },
];
