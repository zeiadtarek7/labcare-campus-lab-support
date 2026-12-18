export function createLabService({ labRepository }) {
  return {
    listLabs() {
      return labRepository.findAll();
    },
  };
}
