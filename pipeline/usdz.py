"""GLB -> USDZ pour « Voir sur ma table » sur iPhone (Quick Look), avec normales et texture.
Usage : python usdz.py plat.glb plat.usdz"""
import sys, os, tempfile, io
import numpy as np, trimesh
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from brillance import rugosite
from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf, Vt, UsdUtils

src, dst = sys.argv[1], sys.argv[2]
m = trimesh.load(src, force='mesh', process=False)
m.merge_vertices(merge_tex=False, merge_norm=True)
V = np.asarray(m.vertices, float); F = np.asarray(m.faces, int); N = np.asarray(m.vertex_normals, float)
uv = getattr(m.visual, 'uv', None)
tmp = tempfile.mkdtemp()
tex = None
mat = getattr(m.visual, 'material', None)
img = getattr(mat, 'baseColorTexture', None) or getattr(mat, 'image', None)
if uv is not None and img is not None:
    img = img.convert('RGB')
    if max(img.size) > 2048: img.thumbnail((2048, 2048))
    tex = 'texture.jpg'; img.save(os.path.join(tmp, tex), quality=88)
    rugosite(img).save(os.path.join(tmp, 'rugosite.png'))
usda = os.path.join(tmp, 'plat.usdc')
st = Usd.Stage.CreateNew(usda)
UsdGeom.SetStageUpAxis(st, UsdGeom.Tokens.y); UsdGeom.SetStageMetersPerUnit(st, 1.0)
root = UsdGeom.Xform.Define(st, '/Plat'); st.SetDefaultPrim(root.GetPrim())
mesh = UsdGeom.Mesh.Define(st, '/Plat/Geom')
mesh.CreatePointsAttr(Vt.Vec3fArray.FromNumpy(V.astype(np.float32)))
mesh.CreateFaceVertexCountsAttr(Vt.IntArray.FromNumpy(np.full(len(F), 3, np.int32)))
mesh.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(F.reshape(-1).astype(np.int32)))
mesh.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(N.astype(np.float32))); mesh.SetNormalsInterpolation(UsdGeom.Tokens.vertex)
mesh.CreateSubdivisionSchemeAttr(UsdGeom.Tokens.none)
mesh.CreateExtentAttr([Gf.Vec3f(*V.min(0)), Gf.Vec3f(*V.max(0))])
mt = UsdShade.Material.Define(st, '/Plat/Mat')
sh = UsdShade.Shader.Define(st, '/Plat/Mat/Surface'); sh.CreateIdAttr('UsdPreviewSurface')
sh.CreateInput('roughness', Sdf.ValueTypeNames.Float).Set(0.85)
sh.CreateInput('metallic', Sdf.ValueTypeNames.Float).Set(0.0)
if tex:
    pv = UsdGeom.PrimvarsAPI(mesh).CreatePrimvar('st', Sdf.ValueTypeNames.TexCoord2fArray, UsdGeom.Tokens.vertex)
    pv.Set(Vt.Vec2fArray.FromNumpy(np.asarray(uv, np.float32)))
    rd = UsdShade.Shader.Define(st, '/Plat/Mat/stReader'); rd.CreateIdAttr('UsdPrimvarReader_float2')
    rd.CreateInput('varname', Sdf.ValueTypeNames.String).Set('st')
    tx = UsdShade.Shader.Define(st, '/Plat/Mat/Tex'); tx.CreateIdAttr('UsdUVTexture')
    tx.CreateInput('file', Sdf.ValueTypeNames.Asset).Set(tex)
    tx.CreateInput('st', Sdf.ValueTypeNames.Float2).ConnectToSource(rd.ConnectableAPI(), 'result')
    tx.CreateInput('sourceColorSpace', Sdf.ValueTypeNames.Token).Set('sRGB')
    tx.CreateInput('wrapS', Sdf.ValueTypeNames.Token).Set('repeat'); tx.CreateInput('wrapT', Sdf.ValueTypeNames.Token).Set('repeat')
    tx.CreateOutput('rgb', Sdf.ValueTypeNames.Float3)
    sh.CreateInput('diffuseColor', Sdf.ValueTypeNames.Color3f).ConnectToSource(tx.ConnectableAPI(), 'rgb')
    tr = UsdShade.Shader.Define(st, '/Plat/Mat/Rug'); tr.CreateIdAttr('UsdUVTexture')
    tr.CreateInput('file', Sdf.ValueTypeNames.Asset).Set('rugosite.png')
    tr.CreateInput('st', Sdf.ValueTypeNames.Float2).ConnectToSource(rd.ConnectableAPI(), 'result')
    tr.CreateInput('sourceColorSpace', Sdf.ValueTypeNames.Token).Set('raw')
    tr.CreateOutput('r', Sdf.ValueTypeNames.Float)
    sh.GetInput('roughness').ConnectToSource(tr.ConnectableAPI(), 'r')  # la sauce brille, le reste reste mat
else:
    c = np.asarray(m.visual.to_color().vertex_colors)[:, :3].mean(0) / 255 if hasattr(m.visual, 'to_color') else np.array([.8, .8, .8])
    sh.CreateInput('diffuseColor', Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*map(float, c)))
mt.CreateSurfaceOutput().ConnectToSource(sh.ConnectableAPI(), 'surface')
UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(mt)
st.GetRootLayer().Save()
cwd = os.getcwd(); dst = os.path.abspath(dst); os.chdir(tmp)
ok = UsdUtils.CreateNewARKitUsdzPackage(Sdf.AssetPath('plat.usdc'), dst)
os.chdir(cwd)
print('usdz', ok, dst, os.path.getsize(dst))
