extends Node3D

const CAB = preload("res://assets/carriage.glb")
const COLORS := [Color("#8d745e"),Color("#c99137"),Color("#c25642"),Color("#8e639b"),Color("#668451"),Color("#547ea0"),Color("#63847e"),Color("#b27a43")]
const MARKS := ["•","◒","●","◆","▲","■","✚","✦"]
const SEAT_X := [-1.25, 0.0, 1.25]
const SEAT_Z := [-3.10, -1.62, 1.62, 3.10]

var camera: Camera3D
var car: Node3D
var exterior: Node3D
var pawns := {}
var marks: Node3D
var key: DirectionalLight3D
var ambient: Environment
var clouds: CPUParticles3D
var material_cache := {}
var biome := -1
var slides: Dictionary = {}
var drop_marker: MeshInstance3D
var drag_target := -1

func _ready() -> void:
	car = CAB.instantiate()
	add_child(car)
	marks = Node3D.new()
	add_child(marks)
	drop_marker=_cylinder(self,Vector3.ZERO,.29,.038,Color("#398457"),28)
	drop_marker.hide()
	camera = Camera3D.new()
	add_child(camera)
	camera.position = Vector3(6.1, 21.0, 8.5)
	camera.look_at(Vector3(0, .8, 0))
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 14.15
	camera.keep_aspect = Camera3D.KEEP_WIDTH
	camera.current = true
	var environment_node := WorldEnvironment.new()
	ambient = Environment.new()
	ambient.background_mode = Environment.BG_CLEAR_COLOR
	ambient.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	ambient.ambient_light_color = Color("#fff3d4")
	ambient.ambient_light_energy = .54
	environment_node.environment = ambient
	add_child(environment_node)
	key = DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-58, -37, 0)
	key.light_color = Color("#fff1d0")
	key.light_energy = 1.14
	key.shadow_enabled = true
	key.directional_shadow_max_distance = 36.0
	add_child(key)
	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = Vector3(-36, 152, 15)
	fill.light_color = Color("#cddcf0")
	fill.light_energy = .20
	add_child(fill)

static func variant(stop: int) -> int:
	if stop < 2: return 0
	if stop < 5: return 1
	return 2

func weather(stop: int, quiet: bool) -> void:
	var target := variant(stop)
	if target != biome:
		biome = target
		if is_instance_valid(exterior):
			remove_child(exterior)
			exterior.queue_free()
		exterior = Node3D.new()
		add_child(exterior)
		clouds = null
		match biome:
			0: _sun()
			1: _rain()
			2: _snow()
	if is_instance_valid(clouds):
		clouds.emitting = not quiet
		clouds.visible = not quiet

func _sun() -> void:
	key.light_color = Color("#ffdeae")
	key.light_energy = .98
	ambient.ambient_light_color = Color("#ffefcf")
	var tan := Color("#d3ac75")
	_box(exterior, Vector3(0,-.55,0), Vector3(7.7,.34,11.8), tan)
	_box(exterior, Vector3(-2.95,-.16,.33), Vector3(1.35,.35,9.7), Color("#e8cca0"))
	_box(exterior, Vector3(-2.95,.58,-4.12), Vector3(1.25,1.18,1.68), Color("#f8e5bb"))
	_box(exterior, Vector3(-2.85,1.27,-4.12), Vector3(1.60,.20,1.97), Color("#c45e44"))
	for i in range(4):
		_box(exterior, Vector3(-2.57,1.38,-4.8 + .44*i), Vector3(1.01,.035,.15), Color("#f2dfb6"))
	for i in range(3):
		_box(exterior, Vector3(-2.31,.73,-4.62 + .44*i), Vector3(.055,.37,.31), Color("#7299a1"))
	_tree(Vector3(3.13,0,3.25), false, Color("#a3a355"))
	_tree(Vector3(3.13,0,-3.9), false, Color("#a3a355"))
	_bench(Vector3(-2.87,0,2.7), Color("#a07251"))

func _rain() -> void:
	key.light_color = Color("#c9dcd6")
	key.light_energy = .79
	ambient.ambient_light_color = Color("#dfebd3")
	_box(exterior, Vector3(0,-.55,0), Vector3(7.7,.35,11.8), Color("#89a17a"))
	_box(exterior, Vector3(-2.95,-.16,.33), Vector3(1.40,.33,9.9), Color("#a2b193"))
	for point: Vector3 in [Vector3(3.03,0,3.7),Vector3(-3.10,0,-4.65),Vector3(3.14,0,-3.6)]:
		_tree(point, false, Color("#64815c"))
	for point: Vector3 in [Vector3(3.04,.04,2.51),Vector3(2.90,.04,-2.62),Vector3(-2.60,.03,3.72)]:
		_cylinder(exterior, point, .43, .025, Color("#5d8793"), 28).scale.z = .62
		_cylinder(exterior, point + Vector3(.06,.018,.03), .13, .009, Color("#8ab0b1"), 24).scale.z = .7
	for z in [-2.4,-3.72]:
		_cylinder(exterior, Vector3(-3.30,.63,z), .045, 1.22, Color("#455777"))
	_box(exterior, Vector3(-3.13,1.28,-3.06), Vector3(1.06,.17,1.68), Color("#415b68"))
	_bench(Vector3(-3.10,0,-3.05), Color("#708f82"))
	_precipitation(false)

func _snow() -> void:
	key.light_color = Color("#d8e9ff")
	key.light_energy = .84
	ambient.ambient_light_color = Color("#e0eef4")
	_box(exterior, Vector3(0,-.55,0), Vector3(7.7,.35,11.8), Color("#a9c5cb"))
	_box(exterior, Vector3(0,-.335,0), Vector3(7.62,.12,11.72), Color("#e9efed"))
	_box(exterior, Vector3(-2.97,-.11,.20), Vector3(1.34,.33,9.92), Color("#c7dce0"))
	for point: Vector3 in [Vector3(3.07,0,3.72),Vector3(-3.11,0,-4.52),Vector3(3.08,0,-3.72)]:
		_tree(point, true, Color("#497260"))
	for point: Vector3 in [Vector3(2.94,-.155,2.65),Vector3(2.68,-.125,-2.44),Vector3(-2.54,-.14,4.44)]:
		_sphere(exterior, point, .53, Color("#f2f6f1")).scale = Vector3(1.13,.37,.8)
	_bench(Vector3(-2.93,0,2.45), Color("#95b2b9"))
	_precipitation(true)

func _bench(p: Vector3, color: Color) -> void:
	_box(exterior,p + Vector3(0,.35,0),Vector3(.44,.12,1),color)
	for z in [-.39,.39]:
		_box(exterior,p + Vector3(0,.165,z),Vector3(.30,.34,.12),Color("#36434a"))
	_box(exterior,p + Vector3(-.2,.56,0),Vector3(.09,.34,1),color)

func _tree(p: Vector3, snowy: bool, foliage: Color) -> void:
	_cylinder(exterior,p + Vector3(0,.51,0),.105,1.07,Color("#6a4f41"),12)
	if snowy:
		for i in range(3):
			var y := .83 + float(i) * .32
			var radius := .62 - float(i) * .13
			_cylinder(exterior,p+Vector3(0,y,0),radius,.68,foliage,11,0.0)
			_cylinder(exterior,p+Vector3(0,y+.14,0),radius*.84,.55,Color("#f3f5ef"),11,0.0)
	else:
		_sphere(exterior,p + Vector3(-.17,1.13,.04),.48,foliage)
		_sphere(exterior,p + Vector3(.20,1.10,-.08),.42,foliage.darkened(.10))
		_sphere(exterior,p + Vector3(0,1.40,.06),.43,foliage.lightened(.10))

func _precipitation(snow: bool) -> void:
	clouds = CPUParticles3D.new()
	clouds.position = Vector3(0,5.2,0)
	clouds.amount = 65 if snow else 85
	clouds.lifetime = 2.4 if snow else 1.1
	clouds.preprocess = 1.1
	clouds.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	clouds.emission_box_extents = Vector3(4.8,.14,6.6)
	clouds.direction = Vector3(.12,-1,.10)
	clouds.spread = 4
	clouds.initial_velocity_min = 2.0 if snow else 4.1
	clouds.initial_velocity_max = 2.5 if snow else 5.2
	clouds.gravity = Vector3(.4,-.14,0)
	var flake := BoxMesh.new()
	flake.size = Vector3(.055,.058 if snow else .25,.055 if snow else .035)
	flake.material = _mat(Color("#f7fcfc") if snow else Color("#b7cfd4"))
	clouds.mesh = flake
	exterior.add_child(clouds)

func spot(index: int) -> Vector3:
	var x: float = SEAT_X[index%3]
	var z: float = SEAT_Z[floori(float(index)/3.0)]
	return Vector3(x,1.49 if index%3==1 else 1.68,z)

func hit(point: Vector2) -> int:
	var result := -1
	var best := 30.0
	for i in range(12):
		var p := camera.unproject_position(spot(i)+Vector3(0,.14 if not pawns.has(i) else .43,0))
		var distance := p.distance_to(point)
		if distance < best:
			result = i
			best = distance
	return result

func setup(cells: Array) -> void:
	preview_drop(-1)
	for p: Node3D in pawns.values():
		_stop_slide(p)
		p.queue_free()
	pawns.clear()
	for i in range(cells.size()):
		if cells[i] != -1:
			var p := _figure(cells[i], i)
			p.position = spot(i)
			pawns[i] = p

func highlight(cells: Array, selected: int, queue_selected: bool, current: int) -> void:
	for item: Node3D in marks.get_children():
		item.queue_free()
	for i in range(cells.size()):
		var p := spot(i)
		if i == selected:
			_cylinder(marks,p - Vector3(0,.02,0),.55,.085,Color("#7fa35c"),28)
		elif cells[i] == -1 and (selected >= 0 or queue_selected):
			_cylinder(marks,p+Vector3(0,.03,0),.095,.035,Color("#7fa35c"),14)
		elif cells[i] == current:
			_cylinder(marks,p-Vector3(0,.02,0),.50,.064,Color("#dc785c"),28)

func preview_drop(index: int, consequence:=0) -> void:
	drag_target=index
	drop_marker.visible=index>=0
	if index>=0:
		drop_marker.position=spot(index)+Vector3(0,.067,0)
		drop_marker.material_override=_mat(Color("#c85240") if consequence<0 else Color("#246d4e") if consequence>0 else Color("#398457"))

# Two logical door cells per side share the center opening in the 3D carriage.
func _threshold(door: int) -> Array[Vector3]:
	var side:=signf(spot(door).x)
	return [Vector3(side*1.52,1.49,0.0),Vector3(side*1.95,1.35,0.0),
		Vector3(side*2.23,.86,0.0),Vector3(side*2.78,.49,0.0)]

func arrival_points(index: int, door: int) -> Array[Vector3]:
	var end:=spot(index)
	var points:=_threshold(door)
	points.reverse()
	points.append(Vector3(0,1.49,0))
	points.append(Vector3(0,1.49,end.z))
	points.append(end)
	return points

func exit_points(cells: Array) -> Array[Vector3]:
	var points: Array[Vector3]=[]
	for cell: int in cells:
		points.append(spot(cell))
	points.append_array(_threshold(cells.back()))
	return points

func show_long_paths(late: Array[int]) -> void:
	for cell: int in late:
		var position_:=spot(cell)+Vector3(0,.034,0)
		_cylinder(marks,position_,.44,.044,Color("#876399"),24)
		var pin := _box(marks,position_+Vector3(.32,.08,.28),Vector3(.15,.16,.15),Color("#633c7d"))
		pin.rotation.y=PI*.25

func place(index: int, dest: int, door: int, quiet: bool) -> void:
	var p:=_figure(dest,index)
	pawns[index]=p
	if quiet:
		p.position=spot(index)
		return
	var path:=arrival_points(index,door)
	p.position=path[0]
	_travel(p,path,.37)

func relocate(old: int, index: int, quiet: bool) -> void:
	if not pawns.has(old):
		return
	var p: Node3D = pawns[old]
	pawns.erase(old)
	pawns[index] = p
	_stop_slide(p)
	if quiet:
		p.position=spot(index)
	elif absf(p.position.x)>1.48 and absf(p.position.z)<.12:
		# A quick second move can retarget a traveler still on the steps. Do not cut through the wall.
		var path:=arrival_points(index,3 if p.position.x<0.0 else 5)
		while path.size()>1 and absf(path[0].x)>=absf(p.position.x):
			path.pop_front()
		path.push_front(p.position)
		_travel(p,path,.28)
	else:
		_slide(p,spot(index),.18)

func exit_route(cells: Array, quiet: bool, delay: float) -> float:
	var index: int=cells[0]
	if not pawns.has(index):
		return 0.0
	var p:Node3D=pawns[index]
	pawns.erase(index)
	_stop_slide(p)
	if quiet:
		p.queue_free()
		return 0.0
	var duration:=.31+minf(.15,.024*(cells.size()-1))
	_travel(p,exit_points(cells),duration,delay,true)
	return delay+duration

func _travel(p: Node3D, path: Array[Vector3], duration: float, delay:=0.0, leaves:=false) -> void:
	var t:=p.create_tween()
	slides[p]=t
	if delay>0.0:
		t.tween_interval(delay)
	var points: Array[Vector3]=path.duplicate()
	points[0]=p.position
	var length:=0.0
	for i in range(1,points.size()):
		length+=points[i-1].distance_to(points[i])
	for i in range(1,points.size()):
		var distance:=points[i-1].distance_to(points[i])
		if distance<.001:
			continue
		var segment:=duration*distance/maxf(length,.001)
		t.tween_property(p,"position",points[i],segment)
		if leaves and i==points.size()-1:
			t.parallel().tween_property(p,"scale",Vector3.ONE*.83,segment)
	t.tween_callback(func():
		slides.erase(p)
		if leaves:
			p.queue_free())

func _stop_slide(p: Node3D) -> void:
	if slides.has(p):
		slides[p].kill()
		slides.erase(p)

func _slide(p: Node3D, at: Vector3, duration: float) -> void:
	var t := p.create_tween()
	slides[p]=t
	var mid := p.position.lerp(at,.53)+Vector3(0,.18,0)
	t.tween_property(p,"position",mid,duration*.43).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	t.tween_property(p,"position",at,duration*.57).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	t.tween_callback(func(): slides.erase(p))

func _figure(destination: int, index: int) -> Node3D:
	var p := Node3D.new()
	add_child(p)
	p.rotation_degrees.y = -10
	var dark := Color("#273138")
	var skin: Color = [Color("#e4a77d"),Color("#b87959"),Color("#885940"),Color("#eeb89a")][(index+destination)%4]
	var hair: Color = [Color("#542f28"),Color("#292931"),Color("#774631")][(index*2+destination)%3]
	var coat: Color = COLORS[destination]
	for x in [-.16,.16]:
		_box(p,Vector3(x,.12,.02),Vector3(.24,.23,.33),dark)
		_sphere(p,Vector3(x,.075,.075),.136,dark).scale = Vector3(1,.55,1.50)
	_sphere(p, Vector3(0,.48,0), .33,coat).scale = Vector3(1.06,1.12,.77)
	for x in [-.29,.29]:
		_sphere(p,Vector3(x,.46,.01),.132,coat)
		_sphere(p,Vector3(x,.37,.10),.078,skin)
	_sphere(p,Vector3(0,.89,.035),.27,skin)
	if index%3 == 0:
		_sphere(p,Vector3(0,1.04,-.015),.257,hair).scale.y=.58
		_box(p,Vector3(0,1.00,.20),Vector3(.52,.05,.22),hair)
	elif index%3 == 1:
		for q: Vector3 in [Vector3(.165,1.06,0),Vector3(-.16,1.05,-.02),Vector3(.02,1.13,.037)]:
			_sphere(p,q,.141,hair)
	else:
		_sphere(p,Vector3(-.055,1.048,-.058),.256,hair).scale.y=.67
	for x in [-.077,.077]:
		_sphere(p,Vector3(x,.899,.278),.017,dark)
	var pin := Label3D.new()
	pin.text = MARKS[destination]
	pin.pixel_size = .012
	pin.font_size = 27
	pin.outline_size = 6
	pin.modulate = Color("#fff7db")
	pin.outline_modulate = coat.darkened(.46)
	pin.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	pin.position = Vector3(.31,1.08,.33)
	pin.no_depth_test = true
	p.add_child(pin)
	return p

func _mat(color: Color) -> StandardMaterial3D:
	if not material_cache.has(color):
		var m := StandardMaterial3D.new()
		m.albedo_color=color
		m.roughness=.83
		material_cache[color]=m
	return material_cache[color]

func _mesh(where: Node3D, pos: Vector3, m: Mesh, color: Color) -> MeshInstance3D:
	var item := MeshInstance3D.new()
	item.mesh = m
	item.material_override = _mat(color)
	item.position = pos
	where.add_child(item)
	return item

func _box(where: Node3D, pos: Vector3, size: Vector3, color: Color) -> MeshInstance3D:
	var m := BoxMesh.new()
	m.size=size
	return _mesh(where,pos,m,color)

func _sphere(where: Node3D, pos: Vector3, radius: float, color: Color) -> MeshInstance3D:
	var m := SphereMesh.new()
	m.radius=radius
	m.height=radius*2.0
	m.radial_segments=12
	m.rings=6
	return _mesh(where,pos,m,color)

func _cylinder(where: Node3D, pos: Vector3, radius: float, height: float, color: Color, sides := 16, top := -1.0) -> MeshInstance3D:
	var m := CylinderMesh.new()
	m.bottom_radius=radius
	m.top_radius=radius if top < 0.0 else top
	m.height=height
	m.radial_segments=sides
	return _mesh(where,pos,m,color)

func show_flow(paths: Dictionary, obstructions: Array, doors: Array, next: bool) -> void:
	var jade := Color("#517f63") if not next else Color("#517a90")
	var amber := Color("#cf9a43")
	var red := Color("#a64438")
	# Show physical platform access even when nobody is due at this stop.
	for side in [-1,1]:
		var open: bool = doors.has(3 if side==-1 else 5)
		var pin := Color("#759b77") if open else Color("#9c4e3e")
		_box(marks,Vector3(side*2.15,1.43,0),Vector3(.16,.075,.92),pin)
		if not open:
			for z in [-.31,0.0,.31]:
				var hatch := _box(marks,Vector3(side*2.23,1.49,z),Vector3(.34,.06,.10),Color("#f4cd7b"))
				hatch.rotation_degrees.y=29.0
	for i: int in obstructions:
		_cylinder(marks,spot(i)-Vector3(0,.01,0),.54,.074,amber,22)
	for i: int in paths:
		var step: Array=paths[i]
		if step.is_empty():
			_cylinder(marks,spot(i)-Vector3(0,.014,0),.56,.092,red,26)
			var mark := Label3D.new()
			mark.text="×"
			mark.position=spot(i)+Vector3(-.25,1.24,.39)
			mark.font_size=38
			mark.outline_size=8
			mark.no_depth_test=true
			mark.outline_modulate=red.darkened(.24)
			mark.billboard=BaseMaterial3D.BILLBOARD_ENABLED
			marks.add_child(mark)
			continue
		var points:=exit_points(step)
		points.resize(step.size()+2)
		for j in range(points.size()):
			var pos:=points[j]
			points[j]=pos+Vector3(0,.19,0)
		for q in range(points.size()-1):
			for n in range(1,5):
				var t:=float(n)/5
				_cylinder(marks,points[q].lerp(points[q+1],t),.047,.042,jade,10)
