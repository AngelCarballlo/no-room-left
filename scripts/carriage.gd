extends Node3D

const CAB = preload("res://assets/carriage.glb")
const COLORS := [Color("#8d745e"),Color("#c99137"),Color("#c25642"),Color("#8e639b"),Color("#668451"),Color("#547ea0"),Color("#63847e"),Color("#b27a43")]
const MARKS := ["•","◒","●","◆","▲","■","✚","✦"]
const SEAT_X := [-1.25, 0.0, 1.25]
const SEAT_Z := [-3.10, -1.62, 1.62, 3.10]

# Matte baked-enamel model: cool metal, warm worn fabric and quiet floor values.
const CARRIAGE_FINISH := {
	"sand":"#69665b","track":"#484c4e","steel":"#525d65","sole":"#32404a","darkblue":"#263947",
	"tomato":"#a64337","floor":"#b9a78a","aisle":"#817b69","window":"#60818e","powder":"#799b92",
	"blush":"#ba7455","cream":"#d4c2a4","lemon":"#c89b5b","tilecream":"#c0ab8e","button":"#bd914b",
	"seat":"#c1945e","seatback":"#87634b"
}

var camera: Camera3D
var tram: Node3D
var landscape: Node3D
var gates: Dictionary={}
var gates_open: Dictionary={}
var door_targets: Dictionary={}
var gate_motion: Dictionary={}
var motion_reduced:=false
var station_pose: Tween
var station_index:=-1
var train_phase:="docked"
var car: Node3D
var exterior: Node3D
var pawns := {}
var queue_vis: Node3D
var queue_stamp: Array = []
var marks: Node3D
var key: DirectionalLight3D
var ambient: Environment
var clouds: CPUParticles3D
var fields: Array[CPUParticles3D]=[]
var bank_ripples: Array[MeshInstance3D]=[]
var water_clock:=0.0
var material_cache := {}
var biome := -1
var slides: Dictionary = {}
var gait: Dictionary = {}
var future_overlay: MeshInstance3D
var future_material: StandardMaterial3D
var drop_marker: MeshInstance3D
var drag_target := -1

func _ready() -> void:
	landscape=Node3D.new()
	landscape.name="RailLandscape"
	add_child(landscape)
	queue_vis=Node3D.new()
	queue_vis.name="PlatformWaiters"
	add_child(queue_vis)
	tram=Node3D.new()
	tram.name="TramRig"
	add_child(tram)
	car=CAB.instantiate()
	tram.add_child(car)
	_finish_shell(car)
	_anchor_rail(car)
	_extend_rail()
	_build_gates()
	marks=Node3D.new()
	marks.name="TravelDecisionMarks"
	tram.add_child(marks)
	future_overlay=MeshInstance3D.new()
	future_overlay.name="ExpectedPlatformPaths"
	future_overlay.mesh=ImmediateMesh.new()
	future_overlay.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	tram.add_child(future_overlay)
	future_overlay.hide()
	future_material=StandardMaterial3D.new()
	future_material.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	future_material.vertex_color_use_as_albedo=true
	drop_marker=_cylinder(tram,Vector3.ZERO,.29,.038,Color("#398457"),28)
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
	ambient.ambient_light_energy = .40
	environment_node.environment = ambient
	add_child(environment_node)
	key = DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-58, -37, 0)
	key.light_color = Color("#fff1d0")
	key.light_energy = 1.14
	key.shadow_enabled = true
	key.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	key.directional_shadow_max_distance = 28.0
	add_child(key)
	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = Vector3(-36, 152, 15)
	fill.light_color = Color("#cddcf0")
	fill.light_energy = .13
	add_child(fill)
	var view:=get_viewport() as SubViewport
	if view!=null:
		view.size_changed.connect(_redraw_scene)
	_redraw_scene()
	set_process(false)

func _process(dt: float) -> void:
	if not motion_reduced and not bank_ripples.is_empty():
		water_clock+=minf(dt,.06)
		for i in range(bank_ripples.size()):
			var size:=fposmod(water_clock*.48+float(i)*.27,1.0)*.62+.23
			bank_ripples[i].scale.x=size
			bank_ripples[i].scale.z=size*.58
	for passenger: Node3D in gait.keys():
		var walk: Array=gait[passenger]
		var step: Vector3=passenger.position-walk[0]
		var direction:=Vector2(step.x,step.z)
		walk[0]=passenger.position
		if direction.length_squared()<.00002:
			continue
		var amount:=1.0-exp(-maxf(dt,0)*26.0)
		passenger.rotation.y=lerp_angle(passenger.rotation.y,atan2(direction.x,direction.y),amount)
		walk[1]=fposmod(float(walk[1])+minf(direction.length()/1.07,.19),1.0)
		_pose(passenger,float(walk[1]))

func _pose(passenger: Node3D, phase: float, still:=false) -> void:
	var rig: Array=passenger.get_meta("rig")
	var body: Node3D=rig[0]
	body.position.y=0.0 if still else .023*(1.0-cos(phase*TAU*2.0))
	body.rotation.z=0.0 if still else sin(phase*TAU)*.045
	for i in range(2):
		var leg: Node3D=rig[i+1]
		var arm: Node3D=rig[i+3]
		var cycle:=fposmod(phase+float(i)*.50,1.0)
		var reach:=.168
		var forward:=0.0
		var lift:=0.0
		var boot:=0.0
		if not still:
			if cycle<.59:
				forward=lerpf(reach,-reach,cycle/.59)
			else:
				var recover:=(cycle-.59)/.41
				forward=lerpf(-reach,reach,smoothstep(0.0,1.0,recover))
				lift=sin(recover*PI)*.106
				boot=sin(recover*TAU)*.22
		leg.position.z=forward
		leg.position.y=lift
		leg.rotation.x=boot
		arm.rotation.x=forward*1.98
		var hip:=Vector3(leg.position.x,.352+body.position.y,0.0)
		var ankle:=leg.position+Vector3(0,.096,0.0)
		var tangent:=ankle-hip
		var down:=tangent.normalized()
		var knee_axis:=Vector3(0,down.z,-down.y)
		var bend:=sqrt(maxf(.0039,.155*.155-.25*tangent.length_squared()))
		var knee:Vector3=hip+down*(tangent.length()*.5)+knee_axis*bend
		_limb(rig[i+5],hip,knee)
		_limb(rig[i+7],knee,ankle)

func _limb(part: Node3D, first: Vector3, last: Vector3) -> void:
	var span:=last-first
	part.position=(first+last)*.5
	part.quaternion=Quaternion(Vector3.UP,span.normalized())
	part.scale.y=span.length()/.17

func _rest(passenger: Node3D) -> void:
	if not gait.erase(passenger):
		return
	_pose(passenger,0.0,true)
	passenger.rotation_degrees.y=-10.0
	_update_ticks()

static func variant(stop: int) -> int:
	if stop < 2: return 0
	if stop < 5: return 1
	return 2

# Static frames stay on the viewport texture. The 2D game can keep drawing at its own rate.
func _redraw_scene() -> void:
	var buffer:=get_viewport() as SubViewport
	if buffer==null:
		return
	var translating:=station_pose!=null and station_pose.is_running()
	var precipitation:=not motion_reduced and not fields.is_empty()
	var busy:=translating or precipitation or not slides.is_empty() or not gate_motion.is_empty()
	buffer.render_target_update_mode=SubViewport.UPDATE_ALWAYS if busy else SubViewport.UPDATE_ONCE

func _update_ticks() -> void:
	set_process(not gait.is_empty() or (not motion_reduced and not bank_ripples.is_empty()))

func weather_regions() -> Array[CPUParticles3D]:
	return fields.duplicate()

func weather(stop: int, quiet: bool) -> void:
	var previous:=station_index
	station_index=stop
	motion_reduced=quiet
	if quiet or (previous>=0 and absi(stop-previous)>1):
		_dock_train()
	elif previous>=0 and stop!=previous:
		_arrive(1.0 if stop>previous else -1.0)
	var target := variant(stop)
	if target != biome:
		biome = target
		if is_instance_valid(exterior):
			remove_child(exterior)
			exterior.queue_free()
		exterior = Node3D.new()
		add_child(exterior)
		clouds=null
		fields.clear()
		bank_ripples.clear()
		match biome:
			0: _sun()
			1: _rain()
			2: _snow()
	for field: CPUParticles3D in fields:
		field.emitting=not quiet
		field.visible=not quiet
	for ring: MeshInstance3D in bank_ripples:
		ring.visible=not quiet
	_update_ticks()
	_redraw_scene()

# Track, sleepers and platform paving belong to the scenery, not the moving shell.
func _anchor_rail(piece: Node) -> void:
	for child: Node in piece.get_children():
		var label:=str(child.name).to_lower().replace("_"," ")
		if child is MeshInstance3D and (label.begins_with("sleeper") or label.begins_with("rail") or label.begins_with("station platform") or label.begins_with("tactile paving")):
			child.reparent(landscape,true)
		else:
			_anchor_rail(child)

func _extend_rail() -> void:
	var ties: Array[Vector3]=[]
	for sign_: float in [-1,1]:
		_box(landscape,Vector3(0,-.165,sign_*9.92),Vector3(2.94,.18,9.95),Color("#827268"))
		for i in range(22):
			ties.append(Vector3(0,-.032,sign_*(5.03+float(i)*.45)))
		for rail_x: float in [-1,1]:
			var rail:=_box(landscape,Vector3(rail_x,.031,sign_*9.93),Vector3(.108,.105,9.94),Color("#697c80"))
			rail.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_batch_boxes(landscape,ties,Vector3(2.95,.11,.14),Color("#604d41"))

func _build_gates() -> void:
	var housing:=Color("#6b574a")
	var seal:=Color("#4c493f")
	for side: int in [-1,1]:
		var pieces: Array[Node3D]=[]
		var x:=float(side)*2.09
		_box(tram,Vector3(x,1.34,0),Vector3(.16,.095,1.48),seal)
		for hand: float in [-1,1]:
			var frame:=_box(tram,Vector3(x,1.60,hand*.69),Vector3(.18,.58,.14),housing)
			frame.name=("LeftDoorJamb" if side<0 else "RightDoorJamb")+str(int(hand))
			_box(tram,Vector3(x+float(side)*.065,1.71,hand*.68),Vector3(.067,.10,.10),Color("#ca9f5b"))
			var leaf:=Node3D.new()
			leaf.name=("LeftShutter" if side<0 else "RightShutter")+str(int(hand))
			leaf.position=Vector3(x,1.48,hand*.75)
			tram.add_child(leaf)
			_box(leaf,Vector3(0,.085,0),Vector3(.10,.41,.42),Color("#806352"))
			_box(leaf,Vector3(float(side)*.061,.12,0),Vector3(.027,.25,.34),Color("#be895b"))
			_box(leaf,Vector3(float(side)*.068,.17,0),Vector3(.019,.069,.29),Color("#a96e50"))
			_box(leaf,Vector3(float(side)*.074,.34,-hand*.096),Vector3(.027,.112,.049),Color("#5e645d"))
			pieces.append(leaf)
		gates[side]=pieces
		gates_open[side]=true

func gate_point(side: float) -> Vector2:
	return camera.unproject_position(tram.to_global(Vector3(side*2.50,.95,0)))

func action_gate_at(point: Vector2) -> float:
	for side: int in door_targets:
		if door_targets[side].visible and gate_point(side).distance_to(point)<24:
			return float(side)
	return 0.0

func guide_doors(allowed: Array) -> void:
	for side: int in [-1,1]:
		var live:=false
		for cell: int in allowed:
			if signf(spot(cell).x)==float(side):
				live=true
				break
		if not door_targets.has(side) and live:
			var target:=Label3D.new()
			target.text="◆"
			target.font_size=28
			target.pixel_size=.022
			target.outline_size=5
			target.modulate=Color("#ffe096")
			target.outline_modulate=Color("#322919")
			target.billboard=BaseMaterial3D.BILLBOARD_ENABLED
			target.position=Vector3(float(side)*2.50,1.05,0)
			tram.add_child(target)
			door_targets[side]=target
		if door_targets.has(side):
			door_targets[side].visible=live
	_redraw_scene()

func gate_is_open(side: int) -> bool:
	return bool(gates_open.get(side,false))

func gate_leaf(side: int) -> Node3D:
	return gates[side][1]

func _gate(side: int, opened: bool) -> void:
	if not gates.has(side):
		return
	if opened==gates_open[side] and not motion_reduced:
		return
	gates_open[side]=opened
	if gate_motion.has(side):
		gate_motion[side].kill()
		gate_motion.erase(side)
	var leaves: Array=gates[side]
	var pull:=.75 if opened else .23
	if motion_reduced:
		leaves[0].position.z=-pull
		leaves[1].position.z=pull
		return
	var movement:=create_tween().set_parallel(true)
	gate_motion[side]=movement
	for i in range(2):
		movement.tween_property(leaves[i],"position:z",(-pull if i==0 else pull),.23).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	movement.chain().tween_callback(func():
		gate_motion.erase(side)
		_redraw_scene())
	_redraw_scene()

func station_phase() -> String:
	return train_phase

func _cancel_station_pose() -> void:
	if station_pose!=null and station_pose.is_valid():
		station_pose.kill()
	station_pose=null

func _dock_train() -> void:
	_cancel_station_pose()
	train_phase="docked"
	tram.position=Vector3.ZERO
	tram.rotation=Vector3.ZERO
	marks.visible=true
	if motion_reduced:
		for side: int in [-1,1]:
			_gate(side,gate_is_open(side))

# Only a committed station change calls this, after the last departing rider has cleared the step.
func departure(after: float) -> float:
	if motion_reduced:
		return 0.0
	_cancel_station_pose()
	train_phase="leaving"
	var duration:=.27
	var sequence:=create_tween()
	station_pose=sequence
	if after>0.0: sequence.tween_interval(after)
	sequence.tween_callback(func():
		marks.hide()
		_gate(-1,false)
		_gate(1,false))
	sequence.tween_interval(.08)
	sequence.tween_property(tram,"position:z",1.24,duration-.08).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN)
	_redraw_scene()
	return maxf(after,0.0)+duration

func _arrive(direction: float) -> void:
	_cancel_station_pose()
	train_phase="arriving"
	tram.position.z=-1.24*direction
	tram.rotation.x=-.012*direction
	marks.show()
	var brake:=create_tween().set_parallel(true)
	station_pose=brake
	brake.tween_property(tram,"position:z",.035*direction,.27).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	brake.tween_property(tram,"rotation:x",.008*direction,.23).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	brake.chain().tween_property(tram,"position:z",0.0,.085).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	brake.parallel().tween_property(tram,"rotation:x",0.0,.085)
	brake.chain().tween_callback(func():
		station_pose=null
		train_phase="docked"
		_redraw_scene())
	_redraw_scene()

func _finish_shell(piece: Node) -> void:
	if piece is MeshInstance3D:
		var mesh_piece:=piece as MeshInstance3D
		for surface in range(mesh_piece.mesh.get_surface_count()):
			var mat:=mesh_piece.get_active_material(surface)
			if mat is StandardMaterial3D and CARRIAGE_FINISH.has(mat.resource_name):
				mesh_piece.set_surface_override_material(surface,_mat(Color(CARRIAGE_FINISH[mat.resource_name])))
	for child in piece.get_children():
		_finish_shell(child)

func _plinth(surface: Color, edge: Color) -> void:
	# Continuous terrain: it must run behind the interface at both ends, not frame the puzzle.
	var countryside:=_box(exterior,Vector3(0,-.585,0),Vector3(34,.41,43),surface)
	countryside.name="RailwayGround"
	_box(exterior,Vector3(0,-.357,0),Vector3(4.78,.086,33),edge)

func _batch_boxes(where: Node3D, points: Array[Vector3], dims: Vector3, color: Color) -> void:
	if points.is_empty():
		return
	var piece:=BoxMesh.new()
	piece.size=dims
	piece.material=_mat(color)
	var batch:=MultiMesh.new()
	batch.transform_format=MultiMesh.TRANSFORM_3D
	batch.mesh=piece
	batch.instance_count=points.size()
	for i in range(points.size()):
		batch.set_instance_transform(i,Transform3D(Basis.IDENTITY,points[i]))
	var result:=MultiMeshInstance3D.new()
	result.multimesh=batch
	result.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	where.add_child(result)

func _platform(tone: Color, mortar: Color) -> void:
	_box(exterior,Vector3(-2.95,-.16,.33),Vector3(1.38,.35,9.7),tone)
	for i in range(10):
		_box(exterior,Vector3(-2.95,.023,-3.95+i*.90),Vector3(1.37,.012,.018),mortar)
	_box(exterior,Vector3(-3.56,.022,.33),Vector3(.028,.014,9.66),mortar)

func _sun() -> void:
	key.light_color=Color("#ffe6c1")
	key.light_energy=.77
	ambient.ambient_light_color=Color("#eadcc4")
	_plinth(Color("#b49b77"),Color("#7e6451"))
	_platform(Color("#c5ab86"),Color("#a98968"))
	_town_promenade()
	var kiosk:=Vector3(-3.29,0,-4.04)
	_box(exterior,kiosk+Vector3(0,.62,0),Vector3(1.47,1.22,2.24),Color("#bc8d66"))
	_box(exterior,kiosk+Vector3(0,1.28,0),Vector3(1.65,.18,2.46),Color("#873f37"))
	_box(exterior,kiosk+Vector3(.746,.72,0),Vector3(.025,.50,1.60),Color("#485b61"))
	for z: float in [-.66,0.0,.66]:
		_box(exterior,kiosk+Vector3(.762,.72,z),Vector3(.028,.55,.047),Color("#d4b68c"))
	_box(exterior,kiosk+Vector3(.792,.43,0),Vector3(.20,.08,1.70),Color("#735746"))
	for i in range(7):
		var canopy:=_box(exterior,kiosk+Vector3(.95,1.10,-.78+i*.26),Vector3(.56,.051,.26),Color("#a65e49") if i%2==0 else Color("#dcbb8b"))
		canopy.rotation.z=-.12
	_box(exterior,kiosk+Vector3(.65,1.45,-.58),Vector3(.065,.17,.58),Color("#caae84"))
	_tree(Vector3(3.47,0,3.8),false,Color("#8e914f"))
	_tree(Vector3(3.88,0,-4.71),false,Color("#a39552"))
	_tree(Vector3(4.68,0,6.70),false,Color("#787e47"))
	_bench(Vector3(-3.17,0,2.83),Color("#886650"))
	_planter(Vector3(3.37,0,2.00),Color("#a57053"),Color("#797d51"))
	_town_lantern(Vector3(-3.42,0,-1.62))
	_town_lantern(Vector3(3.90,0,1.94))
	_town_lantern(Vector3(3.88,0,-2.62))

func _town_promenade() -> void:
	var clay:=Color("#957b64")
	_box(exterior,Vector3(4.16,-.325,0),Vector3(3.57,.14,27),Color("#b5997b"))
	_box(exterior,Vector3(-4.09,-.322,0),Vector3(3.31,.14,27),Color("#c0a682"))
	var pavers: Array[Vector3]=[]
	var highlights: Array[Vector3]=[]
	for line in range(52):
		for step in range(7):
			var z:=float(line-26)*.5
			var x:=2.46+float(step)*.45+(.21 if line%2==0 else 0.0)
			var set_: Array[Vector3]=pavers if (line*5+step*7)%7!=0 else highlights
			set_.append(Vector3(x,-.238,z))
			set_.append(Vector3(-x,-.238,z))
	_batch_boxes(exterior,pavers,Vector3(.423,.04,.47),Color("#b29b7a"))
	_batch_boxes(exterior,highlights,Vector3(.423,.04,.47),Color("#baa685"))
	for side: float in [-1,1]:
		_box(exterior,Vector3(side*5.77,-.155,0),Vector3(.10,.19,27),clay)
		_box(exterior,Vector3(side*5.86,-.22,0),Vector3(.14,.10,27),clay.lightened(.12))
		for z: float in [-7.8,5.78]:
			for i in range(5):
				_box(exterior,Vector3(side*(4.15+float(i)*.26),-.203,z),Vector3(.16,.015,1.04),Color("#d2b88b"))

func _town_lantern(pos: Vector3) -> void:
	_cylinder(exterior,pos+Vector3(0,.72,0),.043,1.45,Color("#55564b"),12)
	_cylinder(exterior,pos+Vector3(0,.077,0),.082,.16,Color("#6b6454"),12)
	_box(exterior,pos+Vector3(0,1.45,0),Vector3(.20,.15,.20),Color("#c6ae77"))
	_cylinder(exterior,pos+Vector3(0,1.55,0),.17,.085,Color("#615b4e"),6,.085)

func _rain() -> void:
	key.light_color=Color("#d6e0e0")
	key.light_energy=.64
	ambient.ambient_light_color=Color("#bfcdcd")
	_plinth(Color("#788783"),Color("#4f6966"))
	_platform(Color("#98a39b"),Color("#6b7a76"))
	_river_walk()
	_market_shelter(Vector3(-3.65,0,-3.85))
	_tree(Vector3(3.21,0,4.2),false,Color("#59765c"))
	_tree(Vector3(-4.22,0,-6.41),false,Color("#5a735c"))
	_tree(Vector3(-3.99,0,5.85),false,Color("#567365"))
	for point: Vector3 in [Vector3(3.12,.063,2.52),Vector3(3.20,.06,-2.62),Vector3(-3.35,.055,3.54)]:
		_cylinder(exterior,point,.44,.026,Color("#4f6c75"),24).scale.z=.59
		_add_ripple(point+Vector3(.044,.018,.019))
	_precipitation(false)

func _river_walk() -> void:
	var river:=_box(exterior,Vector3(11.18,-.325,0),Vector3(13.44,.038,43),Color("#587d87"))
	river.name="RiverToHorizon"
	_box(exterior,Vector3(4.44,-.300,0),Vector3(.72,.15,43),Color("#746f65"))
	_box(exterior,Vector3(4.25,-.205,0),Vector3(.38,.095,43),Color("#a3a293"))
	_box(exterior,Vector3(4.74,-.255,0),Vector3(.17,.082,43),Color("#6b716b"))
	var wet_steps: Array[Vector3]=[]
	var posts: Array[Vector3]=[]
	var marks_: Array[Vector3]=[]
	for i in range(53):
		var z:=float(i-26)*.78
		wet_steps.append(Vector3(4.60,-.20,z))
		if i not in [23,24,25,26]: posts.append(Vector3(4.27,.25,z))
		if i%2==0:
			marks_.append(Vector3(4.93+float(i%5)*.51,-.293,z+.24))
			marks_.append(Vector3(6.6+float(i%4)*.35,-.293,z-.22))
	_batch_boxes(exterior,wet_steps,Vector3(.52,.092,.744),Color("#828b83"))
	_batch_boxes(exterior,posts,Vector3(.065,.65,.065),Color("#495956"))
	_batch_boxes(exterior,marks_,Vector3(.54,.010,.030),Color("#8b9b97"))
	for side: float in [-1,1]:
		_box(exterior,Vector3(4.28,.53,signf(side)*11.5+1.13),Vector3(.05,.06,20.0),Color("#526562"))
	_river_bridge(Vector3(6.45,.02,-.92))
	var crate:=Vector3(-4.18,-.116,1.34)
	_box(exterior,crate,Vector3(.46,.29,.45),Color("#82705b"))
	_box(exterior,crate+Vector3(.13,.15,.02),Vector3(.033,.014,.41),Color("#aa9975"))
	_box(exterior,crate+Vector3(-.14,.15,.02),Vector3(.033,.014,.41),Color("#aa9975"))

func _river_bridge(pos: Vector3) -> void:
	_box(exterior,pos,Vector3(4.10,.14,1.25),Color("#675c4d"))
	var timber: Array[Vector3]=[]
	for i in range(23):
		timber.append(pos+Vector3(-1.96+float(i)*.177,.095,0))
	_batch_boxes(exterior,timber,Vector3(.165,.042,1.18),Color("#947b58"))
	for z: float in [-.60,.60]:
		for x: float in [-1.93,-.70,.57,1.88]:
			_box(exterior,pos+Vector3(x,.33,z),Vector3(.07,.59,.07),Color("#3d5253"))
		_box(exterior,pos+Vector3(0,.61,z),Vector3(4.13,.052,.061),Color("#4e6563"))
		_box(exterior,pos+Vector3(0,.37,z),Vector3(4.13,.042,.049),Color("#647471"))

func _market_shelter(pos: Vector3) -> void:
	_box(exterior,pos+Vector3(0,.03,0),Vector3(1.48,.15,2.31),Color("#83877d"))
	for z: float in [-.94,.94]:
		_box(exterior,pos+Vector3(-.54,.70,z),Vector3(.076,1.34,.075),Color("#394e54"))
		_box(exterior,pos+Vector3(.54,.70,z),Vector3(.076,1.34,.075),Color("#394e54"))
	var roof:=_box(exterior,pos+Vector3(0,1.4,0),Vector3(1.69,.13,2.57),Color("#415c65"))
	roof.rotation.z=-.064
	var ribs: Array[Vector3]=[]
	for i in range(13):
		ribs.append(pos+Vector3(0,1.47,-1.16+float(i)*.185))
	_batch_boxes(exterior,ribs,Vector3(1.68,.016,.027),Color("#58737b"))
	_box(exterior,pos+Vector3(-.58,.81,0),Vector3(.041,.61,1.91),Color("#748f96"))
	_box(exterior,pos+Vector3(-.55,1.11,0),Vector3(.062,.04,1.96),Color("#a1b5b6"))
	_box(exterior,pos+Vector3(.55,1.29,-.19),Vector3(.129,.05,.97),Color("#ccb681"))
	_bench(pos+Vector3(-.28,0,0),Color("#607e78"))

func _snow() -> void:
	key.light_color=Color("#e2e8fc")
	key.light_energy=.68
	ambient.ambient_light_color=Color("#d2dbed")
	_plinth(Color("#b8c5c6"),Color("#7e9095"))
	_platform(Color("#a9b8bf"),Color("#889da5"))
	_alpine_cuts()
	_alpine_shed(Vector3(-3.85,-.12,-4.59))
	for point: Vector3 in [Vector3(3.64,-.10,3.98),Vector3(-3.91,-.10,-7.10),Vector3(3.28,-.10,-4.16),Vector3(4.79,-.08,5.14),Vector3(-4.3,-.08,5.77)]:
		_tree(point,true,Color("#4c6b65"))
	for point: Vector3 in [Vector3(3.21,-.217,2.77),Vector3(3.18,-.21,-2.36),Vector3(-3.21,-.21,4.52)]:
		_sphere(exterior,point,.55,Color("#d8e1e2")).scale=Vector3(1.14,.42,.81)
	_bench(Vector3(-3.36,-.06,2.64),Color("#738a94"))
	for pos: Vector3 in [Vector3(-3.64,-.12,3.55),Vector3(3.71,-.12,-2.42)]:
		_cylinder(exterior,pos+Vector3(0,.61,0),.043,1.22,Color("#4a5d6b"),10)
		_box(exterior,pos+Vector3(0,1.21,0),Vector3(.22,.26,.22),Color("#d8b27d"))
		_box(exterior,pos+Vector3(0,1.38,0),Vector3(.33,.07,.29),Color("#53646d"))
		_box(exterior,pos+Vector3(.029,1.427,.024),Vector3(.24,.027,.20),Color("#dce4e4"))
	_precipitation(true)

func _alpine_cuts() -> void:
	var grit: Array[Vector3]=[]
	var ice: Array[Vector3]=[]
	var compact_snow:=Color("#d1dad9")
	for i in range(34):
		var z:=float(i-17)*.72
		var sway:=sin(float(i)*.45)*.13
		grit.append(Vector3(2.40+sway,-.255,z))
		grit.append(Vector3(-2.39-sway,-.257,z))
		if i%2==0:
			ice.append(Vector3(3.04+sway,-.262,z))
			ice.append(Vector3(-3.06-sway,-.261,z))
	_batch_boxes(exterior,grit,Vector3(.29,.042,.69),Color("#7d8990"))
	_batch_boxes(exterior,ice,Vector3(.82,.031,.69),compact_snow)
	for side: float in [-1,1]:
		for i in range(6):
			var z:=float(i-2)*2.21+.53*side
			var x:=side*(4.27+.23*cos(float(i)*1.17))
			_sphere(exterior,Vector3(x,-.20,z),.73,Color("#8d9ba4")).scale=Vector3(1.19,.74,.85)
			_sphere(exterior,Vector3(x-.13*side,.06,z+.055),.65,compact_snow).scale=Vector3(1.15,.42,.89)
		for z: float in [-8.71,7.47]:
			_cylinder(exterior,Vector3(3.79*side,.31,z),.055,1.09,Color("#706759"),8)
			var sign_:=_box(exterior,Vector3(3.79*side,.79,z),Vector3(.39,.091,.33),Color("#bc855c"))
			sign_.rotation.z=.22*side

func _alpine_shed(pos: Vector3) -> void:
	_box(exterior,pos+Vector3(0,.50,0),Vector3(1.46,1.08,2.01),Color("#786d5e"))
	_box(exterior,pos+Vector3(.741,.56,0),Vector3(.025,.75,.56),Color("#5a635f"))
	_box(exterior,pos+Vector3(.754,.61,-.58),Vector3(.026,.38,.35),Color("#cba773"))
	_box(exterior,pos+Vector3(.755,.61,.58),Vector3(.026,.38,.35),Color("#cba773"))
	var boards: Array[Vector3]=[]
	for i in range(7):
		boards.append(pos+Vector3(.752,.25+float(i)*.114,.621))
		boards.append(pos+Vector3(.752,.25+float(i)*.114,-.621))
	_batch_boxes(exterior,boards,Vector3(.026,.028,.75),Color("#675f55"))
	for side: float in [-1,1]:
		var roof:=_box(exterior,pos+Vector3(side*.43,1.13,0),Vector3(.92,.14,2.28),Color("#4f5c5d"))
		roof.rotation.z=-side*.37
		var cap:=_box(exterior,pos+Vector3(side*.42,1.217,-.024),Vector3(.86,.06,2.23),Color("#dae3e1"))
		cap.rotation.z=-side*.37
	_box(exterior,pos+Vector3(-.25,1.38,.67),Vector3(.24,.66,.28),Color("#73756d"))
	_box(exterior,pos+Vector3(-.25,1.733,.67),Vector3(.31,.073,.33),Color("#aebdbc"))
	_box(exterior,pos+Vector3(.85,.002,.025),Vector3(.35,.076,1.14),Color("#92a1a1"))

func _planter(pos: Vector3, clay: Color, leaves: Color) -> void:
	_cylinder(exterior,pos+Vector3(0,.117,0),.18,.24,clay,10,.23)
	_sphere(exterior,pos+Vector3(0,.32,0),.24,leaves).scale=Vector3(1.0,.70,.85)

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

func _add_ripple(pos: Vector3) -> void:
	var shape:=TorusMesh.new()
	shape.inner_radius=.208
	shape.outer_radius=.225
	shape.rings=18
	shape.ring_segments=5
	var ring:=_mesh(exterior,pos,shape,Color("#9baea9"))
	ring.scale=Vector3(.23,.36,.15)
	ring.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	bank_ripples.append(ring)

func _precipitation(snow: bool) -> void:
	var fall: Mesh
	if snow:
		var flake:=SphereMesh.new()
		flake.radius=.054
		flake.height=.069
		flake.radial_segments=7
		flake.rings=4
		fall=flake
	else:
		var drop:=BoxMesh.new()
		drop.size=Vector3(.024,.23,.023)
		fall=drop
	fall.material=_mat(Color("#e1e9e9") if snow else Color("#abbfc1"))
	for side: float in [-1,1]:
		var field:=CPUParticles3D.new()
		field.position=Vector3(side*4.21,4.35,0)
		field.amount=25 if snow else 32
		field.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		field.lifetime=2.40 if snow else 1.05
		field.preprocess=1.07
		field.emission_shape=CPUParticles3D.EMISSION_SHAPE_BOX
		field.emission_box_extents=Vector3(1.63,.18,12.4)
		field.direction=Vector3(side*.07,-1,.19 if snow else .11)
		field.spread=3.0
		field.initial_velocity_min=1.7 if snow else 3.8
		field.initial_velocity_max=2.3 if snow else 4.7
		field.gravity=Vector3(side*.08,-.14,.021)
		field.scale_amount_min=.66
		field.scale_amount_max=1.14
		field.mesh=fall
		exterior.add_child(field)
		fields.append(field)
	clouds=fields[0]

func spot(index: int) -> Vector3:
	var x: float = SEAT_X[index%3]
	var z: float = SEAT_Z[floori(float(index)/3.0)]
	return Vector3(x,1.49 if index%3==1 else 1.68,z)

func board_global(index: int, rise:=0.0) -> Vector3:
	return tram.to_global(spot(index)+Vector3(0,rise,0))

func hit(point: Vector2) -> int:
	var result := -1
	var best := 30.0
	for i in range(12):
		var p := camera.unproject_position(board_global(i,.14 if not pawns.has(i) else .43))
		var distance := p.distance_to(point)
		if distance < best:
			result = i
			best = distance
	return result

func setup(cells: Array) -> void:
	_dock_train()
	station_index=-1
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
	_redraw_scene()

func waiting_visual_count() -> int:
	return queue_vis.get_child_count()

func waiting_at(point: Vector2) -> int:
	var found := -1
	var radius := 20.0
	# Seat/waiter silhouettes can nearly touch in isometric projection. Give
	# the nearer visible center the click, not whichever group is tested first.
	var seat:=hit(point)
	if seat>=0:
		var seat_pin:=camera.unproject_position(board_global(seat,.14 if not pawns.has(seat) else .43))
		radius=minf(radius,seat_pin.distance_to(point))
	for i in range(queue_vis.get_child_count()):
		var passenger: Node3D=queue_vis.get_child(i)
		var pin := camera.unproject_position(passenger.global_position+Vector3(0,.45,0))
		var distance := pin.distance_to(point)
		if distance<radius:
			found=i
			radius=distance
	return found

func show_waiters(waiting: Array, selected: int, allowed: Array) -> void:
	var side := signf(spot(int(allowed[0])).x) if not allowed.is_empty() else 1.0
	var stamp := [waiting.duplicate(), selected, side]
	if queue_stamp==stamp:
		return
	queue_stamp=stamp
	for child: Node in queue_vis.get_children():
		queue_vis.remove_child(child)
		child.queue_free()
	for i in range(mini(4,waiting.size())):
		var destination:=int(waiting[i])
		var passenger:=Node3D.new()
		queue_vis.add_child(passenger)
		passenger.position=Vector3(side*3.23,.27,-.67+i*.57)
		var coat: Color=COLORS[destination].darkened(.10)
		_cylinder(passenger,Vector3(0,.024,0),.21,.04,Color("#dcedbb") if i==selected else Color("#646459"),12)
		_cylinder(passenger,Vector3(0,.23,0),.13,.37,coat,9,.14)
		_sphere(passenger,Vector3(0,.52,0),.105,Color("#e6bc98"))
		var token:=Label3D.new()
		token.text=MARKS[destination]
		token.position=Vector3(0,.77,0)
		token.pixel_size=.011
		token.font_size=28
		token.outline_size=8
		token.outline_modulate=coat.darkened(.5)
		token.billboard=BaseMaterial3D.BILLBOARD_ENABLED
		passenger.add_child(token)
	_redraw_scene()

func highlight(cells: Array, selected: int, queue_selected: bool, current: int, guidance: Dictionary = {}) -> void:
	for item: Node3D in marks.get_children():
		item.queue_free()
	for i in range(cells.size()):
		var p := spot(i)
		if i == selected:
			_cylinder(marks,p - Vector3(0,.02,0),.55,.085,Color("#7fa35c"),28)
		elif cells[i] == -1 and (selected >= 0 or queue_selected):
			if guidance.has(i):
				var safe: bool=guidance[i]>0
				_cylinder(marks,p+Vector3(0,.048,0),.19 if safe else .15,.045,Color("#edf3ae") if safe else Color("#cb622e"),12 if safe else 3)
			elif guidance.is_empty():
				_cylinder(marks,p+Vector3(0,.03,0),.095,.035,Color("#7fa35c"),14)
		elif cells[i] == current:
			_cylinder(marks,p-Vector3(0,.02,0),.50,.064,Color("#dc785c"),28)
	_redraw_scene()

func preview_drop(index: int, consequence:=0) -> void:
	drag_target=index
	drop_marker.visible=index>=0
	if index>=0:
		drop_marker.position=spot(index)+Vector3(0,.067,0)
		drop_marker.material_override=_mat(Color("#c85240") if consequence<0 else Color("#246d4e") if consequence>0 else Color("#398457"))
	_redraw_scene()

# Two logical door cells per side share the center opening in the 3D carriage.
func show_future_paths(paths: Dictionary) -> void:
	if paths.is_empty() and not future_overlay.visible:
		return
	var mesh := future_overlay.mesh as ImmediateMesh
	mesh.clear_surfaces()
	future_overlay.visible=not paths.is_empty()
	if future_overlay.visible:
		mesh.surface_begin(Mesh.PRIMITIVE_LINES,future_material)
		var up:=Vector3(0,.40,0)
		for index: int in paths:
			var route_: Array=paths[index]
			if route_.is_empty():
				var p:=spot(index)+up
				var x:=Vector3(.18,0,.18)
				var y:=Vector3(.18,0,-.18)
				for arm: Vector3 in [x,y]:
					mesh.surface_set_color(Color("#f07945"))
					mesh.surface_add_vertex(p-arm)
					mesh.surface_add_vertex(p+arm)
				continue
			var points:=exit_points(route_)
			for i in range(points.size()-1):
				var from_: Vector3=points[i]+up
				var to_: Vector3=points[i+1]+up
				for f: float in [0.0,.48]:
					mesh.surface_set_color(Color("#b8e4a0"))
					mesh.surface_add_vertex(from_.lerp(to_,f))
					mesh.surface_add_vertex(from_.lerp(to_,f+.30))
		mesh.surface_end()
	_redraw_scene()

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
	_redraw_scene()

func place(index: int, dest: int, door: int, quiet: bool) -> void:
	var p:=_figure(dest,index)
	pawns[index]=p
	if quiet:
		p.position=spot(index)
		_redraw_scene()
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
		_redraw_scene()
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
		_redraw_scene()
		return 0.0
	var duration:=.31+minf(.15,.024*(cells.size()-1))
	_travel(p,exit_points(cells),duration,delay,true)
	return delay+duration

func _travel(p: Node3D, path: Array[Vector3], duration: float, delay:=0.0, leaves:=false) -> void:
	var t:=p.create_tween()
	slides[p]=t
	gait[p]=[p.position,.19]
	set_process(true)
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
		_rest(p)
		if leaves:
			p.queue_free()
		_redraw_scene())
	_redraw_scene()

func _stop_slide(p: Node3D) -> void:
	if slides.has(p):
		slides[p].kill()
		slides.erase(p)
	_rest(p)

func _slide(p: Node3D, at: Vector3, duration: float) -> void:
	var mid:=p.position.lerp(at,.53)+Vector3(0,.068,0)
	_travel(p,[p.position,mid,at],duration)

func _figure(destination: int, index: int) -> Node3D:
	var p:=Node3D.new()
	p.name="Traveler_%d_%d" % [destination,index]
	tram.add_child(p)
	p.rotation_degrees.y=-10
	var dark:=Color("#343940")
	var boot:=Color("#5a4940")
	var skin: Color=[Color("#dca382"),Color("#bd8868"),Color("#8f654f"),Color("#e4b298")][destination%4]
	var hair: Color=[Color("#5f483a"),Color("#3b3b40"),Color("#865d41")][destination%3]
	var coat: Color=COLORS[destination].darkened(.07)
	var fabric:=coat.darkened(.15)
	var cuff:=coat.lightened(.18)
	var body:=Node3D.new()
	p.add_child(body)
	var rig: Array=[body]
	var thighs: Array[Node3D]=[]
	var shins: Array[Node3D]=[]
	for x: float in [-.16,.16]:
		var leg:=Node3D.new()
		p.add_child(leg)
		leg.position.x=x
		_sphere(leg,Vector3(0,.072,.052),.132,boot).scale=Vector3(1,.57,1.29)
		_sphere(leg,Vector3(0,.03,.056),.127,dark).scale=Vector3(1.02,.29,1.31)
		_box(leg,Vector3(0,.092,.108),Vector3(.158,.024,.044),boot.lightened(.20))
		thighs.append(_cylinder(p,Vector3.ZERO,.097,.17,dark,12,.108))
		shins.append(_cylinder(p,Vector3.ZERO,.085,.17,dark,12,.097))
		rig.append(leg)
	_sphere(body,Vector3(0,.535,0),.33,coat).scale=Vector3(1.04,1.09,.77)
	_sphere(body,Vector3(0,.398,.041),.280,fabric).scale=Vector3(1.09,.36,.78)
	_cylinder(body,Vector3(0,.772,0),.167,.078,cuff,16,.146)
	_box(body,Vector3(0,.60,.24),Vector3(.035,.31,.043),fabric)
	for z: float in [.208,.236,.195]:
		var snap:=_cylinder(body,Vector3(0,.42+z*.70,z),.023,.024,Color("#d3b67d"),8)
		snap.rotation.x=PI*.5
	for x: float in [-.29,.29]:
		var arm:=Node3D.new()
		body.add_child(arm)
		arm.position=Vector3(x,.516,.01)
		_sphere(arm,Vector3.ZERO,.126,coat).scale=Vector3(1,1.22,1)
		_sphere(arm,Vector3(0,-.116,.056),.097,fabric).scale=Vector3(1,1.16,1)
		_sphere(arm,Vector3(0,-.175,.105),.065,skin)
		rig.append(arm)
	_sphere(body,Vector3(0,.916,.035),.259,skin)
	for x: float in [-.245,.245]:
		_sphere(body,Vector3(x,.912,.029),.053,skin.darkened(.035)).scale.y=1.14
	match destination%4:
		0:
			_sphere(body,Vector3(0,1.043,.005),.251,hair).scale.y=.57
			_box(body,Vector3(0,1.024,.2),Vector3(.486,.05,.22),hair)
			_box(body,Vector3(.27,.443,-.111),Vector3(.194,.211,.177),Color("#8d7452"))
		1:
			_sphere(body,Vector3(0,1.080,.017),.253,Color("#544c3e")).scale.y=.55
			_cylinder(body,Vector3(0,1.075,.021),.258,.084,Color("#75694c"),18)
			_sphere(body,Vector3(0,1.245,.009),.063,Color("#9a7951"))
		2:
			for q: Vector3 in [Vector3(.171,1.072,.009),Vector3(-.171,1.075,-.021),Vector3(.028,1.162,.017)]:
				_sphere(body,q,.122,hair)
			var strap:=_box(body,Vector3(.121,.606,.224),Vector3(.044,.30,.043),Color("#977a4e"))
			strap.rotation.z=.51
			var tote:=_box(body,Vector3(.289,.39,-.101),Vector3(.16,.29,.26),Color("#8d754f"))
			tote.rotation.z=.12
		3:
			_sphere(body,Vector3(-.052,1.068,-.061),.244,hair).scale.y=.69
			var scarf:=_box(body,Vector3(.139,.698,.223),Vector3(.075,.24,.055),Color("#b98054"))
			scarf.rotation.z=-.28
			_box(body,Vector3(0,.950,.274),Vector3(.113,.023,.026),dark)
	for x: float in [-.080,.080]:
		_sphere(body,Vector3(x,.948,.273),.022,dark)
		_sphere(body,Vector3(x-.006,.954,.290),.005,Color("#e9d8b5"))
		_sphere(body,Vector3(x*1.44,.899,.250),.027,skin.darkened(.085)).scale.y=.57
	_sphere(body,Vector3(0,.915,.285),.028,skin.darkened(.065))
	_box(body,Vector3(0,.875,.270),Vector3(.08,.013,.018),hair)
	rig.append_array(thighs)
	rig.append_array(shins)
	p.set_meta("rig",rig)
	_pose(p,0.0,true)
	var pin:=Label3D.new()
	pin.text=MARKS[destination]
	pin.pixel_size=.011
	pin.font_size=29
	pin.outline_size=7
	pin.modulate=Color("#fff6d8")
	pin.outline_modulate=coat.darkened(.55)
	pin.billboard=BaseMaterial3D.BILLBOARD_ENABLED
	pin.position=Vector3(.284,1.073,.32)
	pin.no_depth_test=true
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
		if not next: _gate(side,open)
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
	_redraw_scene()
