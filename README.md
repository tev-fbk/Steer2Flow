# Steer2Flow: Training-free steering of video diffusion models for functional object interaction

Jaime Corsetti, Francesco Giuliari, Davide Boscaini, Fabio Poiesi

**[Project website](https://tev-fbk.github.io/steer2flow/)** · **[Paper](https://arxiv.org/abs/2611.41195)** · **[Video](https://tev-fbk.github.io/Steer2Flow/#video)** · **[Results explorer](https://tev-fbk.github.io/Steer2Flow/dashboard.html)**

Steer2Flow is a training-free method that makes a video diffusion model move the right object when a task description refers to it spatially among similar ones (e.g. "open the top left drawer of the dresser").
It reads the target's motion from a few attention heads early in denoising to reject bad seeds, and locks the rest of the scene to the starting image so that only the target moves, giving reliable 3D object flow for robot manipulation.

## News
- Code and the FunFlow benchmark will be released soon.

## Citation
If you find Steer2Flow useful for your work, please cite:
```bibtex
@article{corsetti2026steer2flow,
  title={Training-free steering of video diffusion models for functional object interaction},
  author={Corsetti, Jaime and Giuliari, Francesco and Boscaini, Davide and Poiesi, Fabio},
  journal={arXiv preprint arXiv:2611.41195},
  year={2026}
}
```
