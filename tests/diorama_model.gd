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
	print("Diorama model checks: ", "PASS" if failures==0 else "FAILED")
	quit(0 if failures==0 else 1)
