extends SceneTree

var failures:=0
var scene: Node3D

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr("FAIL: ",why)

func exercise() -> void:
	scene=load("res://scripts/carriage.gd").new()
	root.add_child(scene)
	await process_frame
	expect(scene.has_node("RailLandscape"),"Track and platform are anchored separately from the vehicle")
	if failures>0:
		quit(1)
		return
	var moving: Node3D=scene.get_node("TramRig")
	var fixed: Node3D=scene.get_node("RailLandscape")
	expect(fixed.get_child_count()>=8 and moving.is_ancestor_of(scene.car),"Rail parts are anchored and cutaway model is movable")
	scene.setup([1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1])
	expect(moving.is_ancestor_of(scene.pawns[0]) and moving.is_ancestor_of(scene.marks),"Vehicle carries its riders and marks")
	var p:Vector3=scene.spot(0)
	moving.position.z=-.66
	expect(scene.board_global(0).is_equal_approx(p+Vector3(0,0,-.66)),"Projection follows an offset train, not an imaginary stationary seat")
	scene.weather(2,true)
	scene.show_flow({},[],[5,8],false)
	expect(scene.has_method("gate_is_open"),"Station doors have a physical in-world state")
	if failures>0:
		quit(1)
		return
	expect(scene.gate_is_open(1) and not scene.gate_is_open(-1),"Only the right-hand physical gate opens at Ribera")
	var closed_latch: float=scene.gate_leaf(-1).position.z
	scene.show_flow({},[],[3,6],true)
	expect(scene.gate_is_open(1) and not scene.gate_is_open(-1) and is_equal_approx(scene.gate_leaf(-1).position.z,closed_latch),"Forecast swaps guide markings but never opens the current gate")
	scene.show_flow({},[],[3,6],false)
	expect(not scene.gate_is_open(1) and scene.gate_is_open(-1),"The opposite platform reuses the mechanism")
	expect(scene.has_method("departure"),"Old-platform departure reveals in-world train travel")
	if failures>0:
		quit(1)
		return
	expect(scene.departure(.25)==0.0 and scene.station_phase()=="docked","Reduced motion never animates a departure")
	scene.weather(3,false)
	expect(scene.station_phase()=="arriving" and scene.tram.position.z < -.5,"Advancing to an adjacent station actually rolls the train toward its stop")
	scene.weather(3,true)
	expect(scene.station_phase()=="docked" and scene.tram.position.is_equal_approx(Vector3.ZERO),"Turning on reduced motion safely docks the carriage")
	var walker: Node3D=scene.pawns[0]
	var rig: Array=walker.get_meta("rig")
	expect(rig.size()>=9,"Passenger has distinct foot, shin and thigh visuals")
	if failures>0:
		quit(1)
		return
	scene._pose(walker,.38)
	expect(absf(rig[1].position.z-rig[2].position.z)>.1 and (rig[1].position.y<.03 or rig[2].position.y<.03),"Alternating steps include a planted support foot")
	scene._pose(walker,0.0,true)
	expect(is_zero_approx(rig[1].position.z) and is_zero_approx(rig[2].position.z),"Reversing or reducing movement settles to authentic idle")
	scene.weather(3,false)
	expect(scene.has_method("weather_regions"),"Rain knows which part of the picture is board versus atmosphere")
	if failures>0:
		quit(1)
		return
	var water: MeshInstance3D=scene.exterior.get_node_or_null("RiverToHorizon")
	expect(water!=null and water.mesh.size.z>=40.0,"The river does not end inside the tall mobile field of view")
	var rain: Array=scene.weather_regions()
	expect(rain.size()==2 and rain[0].position.x+rain[0].emission_box_extents.x<-2.0 and rain[1].position.x-rain[1].emission_box_extents.x>2.0,"Rain falls on the railside, not across the seats")
	scene.weather(3,true)
	for field: CPUParticles3D in rain:
		expect(not field.visible and not field.emitting,"Quiet mode disables every decorative emitter")
	print("Diorama model checks: ", "PASS" if failures==0 else "FAILED")
	quit(0 if failures==0 else 1)
