"""A small modelling kit: coloured parts collected into one mesh per model.

Units are day cells. x is right, y is away from the viewer, z is up.
Colour lives in a vertex colour attribute, with soft gradients and ambient occlusion baked in.
Edges sharper than SHARP stay crisp; everything else is shaded round.
"""
import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

MATERIALS = ("paint", "glow", "water", "leaf", "glass")
SHARP = math.radians(38)
TAU = math.tau


def rgb(code):
    """sRGB hex to linear."""
    channels = [int(code[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return Vector([c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels])


def materials():
    found = []
    for name in MATERIALS:
        material = bpy.data.materials.get(name)
        if not material:
            material = bpy.data.materials.new(name)
            material.use_nodes = True
            nodes, links = material.node_tree.nodes, material.node_tree.links
            shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
            color = nodes.new("ShaderNodeVertexColor")
            color.layer_name = "Col"
            links.new(color.outputs["Color"], shader.inputs["Base Color"])
            shader.inputs["Roughness"].default_value = 0.15 if name == "water" else 0.6
            if name == "glass":
                shader.inputs["Alpha"].default_value = 0.3
            if name == "glow":
                links.new(color.outputs["Color"], shader.inputs["Emission Color"])
                shader.inputs["Emission Strength"].default_value = 1.0
        found.append(material)
    return found


class Model:
    def __init__(self, name, seed=1):
        self.name = name
        self.random = random.Random(seed)
        self.verts, self.faces = [], []
        # Per vertex: how light it is, and its own colour if it has one.
        self.lights, self.colors = [], []
        self.halos = []
        self.stack = [Matrix()]
        # Whether prisms are only bevelled around their front and back; finely rounded corners need that.
        self.rims = False

    # Placement

    def at(self, x=0, y=0, z=0, turn=0, scale=1, tilt=(0, 0)):
        """Use as `with model.at(...)`: everything inside is placed relative to here."""
        model = self
        matrix = (
            Matrix.Translation((x, y, z))
            @ Euler((tilt[0], tilt[1], turn)).to_matrix().to_4x4()
            @ Matrix.Scale(scale, 4)
        )

        class Place:
            def __enter__(self):
                model.stack.append(model.stack[-1] @ matrix)

            def __exit__(self, *_):
                model.stack.pop()

        return Place()

    def halo(self, x, y, z, size=1.0):
        """Marks a light that glows at night."""
        self.halos.append((self.stack[-1] @ Vector((x, y, z)), size * self.stack[-1].to_scale().x))

    def add(self, bm, color, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat="paint",
            smooth=True, vary=0.015, grad=0.16, mottle=0.0, paint=None):
        """`grad` darkens the foot of a part, `mottle` makes it patchy, `paint` colours each point."""
        matrix = self.stack[-1] @ Matrix.LocRotScale(Vector(loc), Euler(rot), Vector(scale))
        start = len(self.verts)
        bm.verts.index_update()
        spots = [matrix @ v.co for v in bm.verts]
        low, high = min(v.z for v in spots), max(v.z for v in spots)
        for spot, v in zip(spots, bm.verts):
            up = (spot.z - low) / max(high - low, 1e-6)
            light = 1 - grad * (1 - up) + grad * 0.35 * up
            if mottle:
                light *= 1 + mottle * (noise.noise(spot * 0.55) + 0.5 * noise.noise(spot * 1.7))
            self.lights.append(light if mat != "glow" else 1)
            self.colors.append(paint(v.co) if paint else None)
        self.verts += spots
        base = rgb(color) if isinstance(color, str) else color
        shade = 1 + self.random.uniform(-vary, vary)
        for face in bm.faces:
            # Round parts get one shade, so that their faces can share vertices.
            if not smooth:
                shade = 1 + self.random.uniform(-vary, vary)
            self.faces.append(
                ([start + v.index for v in face.verts], base * shade, MATERIALS.index(mat), smooth)
            )
        bm.free()

    # Parts

    def box(self, color, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.03, **kw):
        """`loc` is the middle of the underside."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        bmesh.ops.translate(bm, vec=(0, 0, size[2] / 2), verts=bm.verts)
        if bevel:
            width = min(bevel, min(size) * 0.45)
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=width, segments=2, profile=0.6, affect="EDGES")
        self.add(bm, color, loc, rot, **kw)

    def cyl(self, color, r1, r2, height, loc=(0, 0, 0), rot=(0, 0, 0), seg=10, **kw):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=max(r2, 0.0001), depth=height)
        bmesh.ops.translate(bm, vec=(0, 0, height / 2), verts=bm.verts)
        self.add(bm, color, loc, rot, **kw)

    def ball(self, color, r, loc=(0, 0, 0), rough=0.0, sub=2, scale=(1, 1, 1), rot=(0, 0, 0), **kw):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
        shift = Vector([self.random.uniform(-50, 50) for _ in range(3)])
        for v in bm.verts:
            v.co *= r * (1 + rough * noise.noise(v.co * 1.8 + shift))
        self.add(bm, color, loc, rot, scale, **kw)

    def dome(self, color, r, loc=(0, 0, 0), seg=16, rings=6, scale=(1, 1, 1), **kw):
        self.lathe(color, [(r * math.cos(a), r * math.sin(a)) for a in
                           [i / rings * math.pi / 2 for i in range(rings + 1)]], loc, seg, scale=scale, **kw)

    def lathe(self, color, profile, loc=(0, 0, 0), seg=16, rot=(0, 0, 0), scale=(1, 1, 1), stripes=None, **kw):
        """Spins (radius, height) points around z. `stripes` colours alternate segments."""
        for band in range(2 if stripes else 1):
            bm = bmesh.new()
            rings = [[bm.verts.new((max(r, 0.0005) * math.cos(i / seg * TAU), max(r, 0.0005) * math.sin(i / seg * TAU), h))
                      for i in range(seg)] for r, h in profile]
            for low, high in zip(rings, rings[1:]):
                for i in range(seg):
                    if stripes and (i * stripes // seg) % 2 != band:
                        continue
                    j = (i + 1) % seg
                    bm.faces.new((low[i], low[j], high[j], high[i]))
            self.add(bm, color[band] if stripes else color, loc, rot, scale, **kw)

    def tube(self, color, points, r1, r2, seg=7, **kw):
        points = [Vector(p) for p in points]
        bm = bmesh.new()
        rings = []
        for i, p in enumerate(points):
            along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            side = along.cross(Vector((0.31, 0.95, 0.05))).normalized()
            other = along.cross(side)
            r = r1 + (r2 - r1) * i / (len(points) - 1)
            rings.append([bm.verts.new(p + (side * math.cos(k / seg * TAU) + other * math.sin(k / seg * TAU)) * r)
                          for k in range(seg)])
        for low, high in zip(rings, rings[1:]):
            for k in range(seg):
                bm.faces.new((low[k], low[(k + 1) % seg], high[(k + 1) % seg], high[k]))
        bm.faces.new(rings[-1])
        bm.faces.new(rings[0][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.add(bm, color, **kw)

    def prism(self, color, outline, depth, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0, **kw):
        """An (x, z) outline, pulled along y and centred on it."""
        bm = bmesh.new()
        front = [bm.verts.new((x, -depth / 2, z)) for x, z in outline]
        back = [bm.verts.new((x, depth / 2, z)) for x, z in outline]
        n = len(outline)
        bm.faces.new(front)
        bm.faces.new(back[::-1])
        for i in range(n):
            bm.faces.new((front[i], back[i], back[(i + 1) % n], front[(i + 1) % n]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bevel:
            edges = [e for e in bm.edges if not self.rims or abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6]
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=3 if self.rims else 2, profile=0.6, affect="EDGES")
        self.add(bm, color, loc, rot, **kw)

    def puff(self, color, outline, thick, loc=(0, 0, 0), rot=(0, 0, 0), middle=(0, 0), rings=6, **kw):
        """An (x, z) outline blown up like a cushion."""
        bm = bmesh.new()
        n = len(outline)
        mx, mz = middle
        sides = []
        for side in (-1, 1):
            rows = []
            for r in range(1, rings + 1):
                a = r / rings * math.pi / 2
                k, y = math.sin(a), math.cos(a) * thick / 2 * side
                if side == 1 and r == rings:
                    rows.append(sides[0][-1])
                else:
                    rows.append([bm.verts.new((mx + (x - mx) * k, y, mz + (z - mz) * k)) for x, z in outline])
            tip = bm.verts.new((mx, thick / 2 * side, mz))
            for i in range(n):
                bm.faces.new((tip, rows[0][i], rows[0][(i + 1) % n]))
            for inner, outer in zip(rows, rows[1:]):
                for i in range(n):
                    bm.faces.new((inner[i], outer[i], outer[(i + 1) % n], inner[(i + 1) % n]))
            sides.append(rows)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.add(bm, color, loc, rot, **kw)

    def pool(self, deep, shallow, rx, ry, loc, wobble=0.08, seg=48, rings=7, mat="water"):
        """Flat water, lighter towards its shore."""
        bm = bmesh.new()
        phase = self.random.uniform(0, 9)
        a_color, b_color = rgb(deep), rgb(shallow)
        rows = []
        for r in range(1, rings + 1):
            row = []
            for i in range(seg):
                a = i / seg * TAU
                k = r / rings * (1 + wobble * (math.sin(a * 3 + phase) + 0.6 * math.sin(a * 5 + phase * 2)))
                row.append(bm.verts.new((rx * k * math.cos(a), ry * k * math.sin(a), 0)))
            rows.append(row)
        bm.faces.new(rows[0])
        for inner, outer in zip(rows, rows[1:]):
            for i in range(seg):
                bm.faces.new((inner[i], outer[i], outer[(i + 1) % seg], inner[(i + 1) % seg]))

        def paint(co):
            k = min(1, math.hypot(co.x / rx, co.y / ry))
            return a_color.lerp(b_color, k ** 3)

        self.add(bm, deep, loc, mat=mat, grad=0, vary=0, paint=paint)

    def disc(self, color, rx, ry, loc, wobble=0.08, seg=36, **kw):
        bm = bmesh.new()
        phase = self.random.uniform(0, 9)
        rim = []
        for i in range(seg):
            a = i / seg * TAU
            r = 1 + wobble * (math.sin(a * 3 + phase) + 0.6 * math.sin(a * 5 + phase * 2))
            rim.append(bm.verts.new((rx * r * math.cos(a), ry * r * math.sin(a), 0)))
        bm.faces.new(rim)
        self.add(bm, color, loc, **kw)

    def text(self, color, words, size, depth, font, weight=0.0, bevel=0.015):
        curve = bpy.data.curves.new("text", "FONT")
        curve.body, curve.size, curve.font = words, size, font
        curve.align_x = "CENTER"
        curve.extrude, curve.offset = depth, weight
        curve.bevel_depth, curve.bevel_resolution, curve.resolution_u = bevel, 1, 5
        holder = bpy.data.objects.new("text", curve)
        bpy.context.collection.objects.link(holder)
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(holder.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bpy.data.objects.remove(holder)
        self.add(bm, color, rot=(math.pi / 2, 0, 0), vary=0)

    # Output

    def build(self, occluders=(), ao=True, reach=1.6, rays=36):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts, [], [f[0] for f in self.faces])
        for material in materials():
            mesh.materials.append(material)
        mesh.polygons.foreach_set("material_index", [f[2] for f in self.faces])
        mesh.polygons.foreach_set("use_smooth", [f[3] for f in self.faces])
        mesh.update()
        mesh.set_sharp_from_angle(angle=SHARP)
        # Round leaves stay round, however bumpy they are.
        leaf = MATERIALS.index("leaf")
        soft = {key for p in mesh.polygons if p.material_index == leaf and p.use_smooth for key in p.edge_keys}
        for edge in mesh.edges:
            if edge.key in soft:
                edge.use_edge_sharp = False
        thing = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(thing)
        # Keeps large faces flat and lets only their rounded edges catch the light.
        weigh = thing.modifiers.new("normals", "WEIGHTED_NORMAL")
        weigh.keep_sharp, weigh.weight = True, 80
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        thing.modifiers.clear()
        thing.data = mesh

        shades = self.occlusion(mesh, occluders, reach, rays) if ao else None
        layer = mesh.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        dark = Vector((0.36, 0.38, 0.52))
        for polygon in mesh.polygons:
            color = self.faces[polygon.index][1]
            glows = self.faces[polygon.index][2] == 1
            for loop in polygon.loop_indices:
                vertex = mesh.loops[loop].vertex_index
                own = self.colors[vertex] or color
                light = self.lights[vertex]
                k = 1 if glows or not shades else shades[loop]
                layer.data[loop].color = [
                    min(1, own[c] * light * (dark[c] + (1 - dark[c]) * k)) for c in range(3)] + [1]
        mesh.color_attributes.active_color = layer
        return thing

    def occlusion(self, mesh, occluders, reach, rays):
        verts, faces = list(self.verts), [f[0] for f in self.faces]
        for other in occluders:
            offset = len(verts)
            verts += other.verts
            faces += [[i + offset for i in f[0]] for f in other.faces]
        tree = BVHTree.FromPolygons(verts, faces)
        spread = []
        for i in range(rays):
            u, a = (i + 0.5) / rays, i * 2.399963
            r = math.sqrt(u)
            spread.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u))))
        shades, seen = [1.0] * len(mesh.loops), {}
        normals = mesh.corner_normals
        for polygon in mesh.polygons:
            for loop in polygon.loop_indices:
                index = mesh.loops[loop].vertex_index
                normal = normals[loop].vector
                key = (index, round(normal.x, 1), round(normal.y, 1), round(normal.z, 1))
                if key not in seen:
                    turn = normal.to_track_quat("Z", "Y")
                    # Start slightly inside the face, so an edge doesn't hit its own neighbour.
                    origin = mesh.vertices[index].co.lerp(polygon.center, 0.06) + polygon.normal * 0.012
                    blocked = 0.0
                    for ray in spread:
                        hit = tree.ray_cast(origin, turn @ ray, reach)[3]
                        if hit is not None:
                            blocked += 1 - hit / reach
                    seen[key] = max(0.0, 1 - 1.25 * blocked / rays)
                shades[loop] = seen[key]
        return shades
