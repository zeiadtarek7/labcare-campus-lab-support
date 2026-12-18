export function createLabController({ labService }) {
  return {
    list(_req, res) {
      const labs = labService.listLabs();
      res.status(200).json({ labs });
    },
  };
}
